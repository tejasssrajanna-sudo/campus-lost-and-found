const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

 const db = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "campus_lost_found",
  ssl: process.env.DB_HOST ? { rejectUnauthorized: false } : undefined,
  waitForConnections: true,
  connectionLimit: 10
});


const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (/^image\/(jpeg|png|webp|jpg)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error("Only JPG, PNG and WEBP images are allowed."));
  }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadDir));

function tokenFor(user) {
  return jwt.sign(
    { id: user.id, role: user.role, name: user.name },
    process.env.JWT_SECRET || "development_secret_change_me",
    { expiresIn: "2d" }
  );
}

function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Login required" });
    req.user = jwt.verify(
      token,
      process.env.JWT_SECRET || "development_secret_change_me"
    );
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired login" });
  }
}

// Allows ONLY admin
function admin(req, res, next) {
  if (req.user?.role !== "admin")
    return res.status(403).json({ message: "Admin access required" });
  next();
}

// Allows BOTH admin AND security
function staff(req, res, next) {
  if (!["admin", "security"].includes(req.user?.role))
    return res.status(403).json({ message: "Admin or Security access required" });
  next();
}

// ---- AUTH ROUTES ----

app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password || password.length < 6)
      return res.status(400).json({ message: "Name, email and password (6+ chars) are required" });
    const hash = await bcrypt.hash(password, 10);
    const [r] = await db.execute(
      "INSERT INTO users(name,email,password) VALUES(?,?,?)",
      [name, email, hash]
    );
    const user = { id: r.insertId, name, email, role: "student" };
    res.json({ token: tokenFor(user), user });
  } catch (e) {
    res.status(400).json({
      message: e.code === "ER_DUP_ENTRY" ? "Email already registered" : "Registration failed"
    });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const [rows] = await db.execute("SELECT * FROM users WHERE email=?", [email]);
  if (!rows.length || !(await bcrypt.compare(password, rows[0].password)))
    return res.status(401).json({ message: "Invalid email or password" });
  const u = rows[0];
  res.json({
    token: tokenFor(u),
    user: { id: u.id, name: u.name, email: u.email, role: u.role }
  });
});

// ---- PUBLIC & STUDENT ROUTES ----

app.get("/api/items", async (req, res) => {
  const { type, search, status } = req.query;
  let sql = "SELECT i.*, u.name reporter FROM items i JOIN users u ON u.id=i.user_id WHERE 1=1";
  const p = [];
  if (type) { sql += " AND i.type=?"; p.push(type); }
  if (status) { sql += " AND i.status=?"; p.push(status); }
  if (search) {
    sql += " AND (i.title LIKE ? OR i.description LIKE ? OR i.category LIKE ? OR i.location LIKE ?)";
    const s = "%" + search + "%";
    p.push(s, s, s, s);
  }
  sql += " ORDER BY i.created_at DESC";
  const [rows] = await db.execute(sql, p);
  res.json(rows);
});

app.get("/api/items/:id", async (req, res) => {
  const [rows] = await db.execute(
    "SELECT i.*,u.name reporter,u.email reporter_email FROM items i JOIN users u ON u.id=i.user_id WHERE i.id=?",
    [req.params.id]
  );
  if (!rows.length) return res.status(404).json({ message: "Item not found" });
  res.json(rows[0]);
});

app.post("/api/items", auth, upload.single("image"), async (req, res) => {
  try {
    const { type, title, description, category, location, event_date } = req.body;
    if (!["lost", "found"].includes(type) || !title || !description || !category || !location || !event_date)
      return res.status(400).json({ message: "All item fields are required" });
    const image = req.file ? "/uploads/" + req.file.filename : null;
    const [r] = await db.execute(
      `INSERT INTO items(user_id,type,title,description,category,location,event_date,image)
       VALUES(?,?,?,?,?,?,?,?)`,
      [req.user.id, type, title, description, category, location, event_date, image]
    );
    res.json({ message: "Report submitted", id: r.insertId });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post("/api/items/:id/claims", auth, async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ message: "Claim message is required" });
  const [items] = await db.execute("SELECT * FROM items WHERE id=?", [req.params.id]);
  if (!items.length) return res.status(404).json({ message: "Item not found" });
  if (items[0].status === "returned" || items[0].status === "closed")
    return res.status(400).json({ message: "This item is no longer available for claims" });
  await db.execute(
    "INSERT INTO claims(item_id,claimant_id,message) VALUES(?,?,?)",
    [req.params.id, req.user.id, message]
  );
  res.json({ message: "Claim submitted to admin/security" });
});

app.get("/api/my-items", auth, async (req, res) => {
  const [rows] = await db.execute(
    "SELECT * FROM items WHERE user_id=? ORDER BY created_at DESC",
    [req.user.id]
  );
  res.json(rows);
});

// ---- ADMIN & SECURITY ROUTES (staff = admin OR security) ----

app.get("/api/admin/stats", auth, staff, async (req, res) => {
  const [[items]] = await db.query(
    "SELECT COUNT(*) total, SUM(type='lost') lost, SUM(type='found') found, SUM(status='returned') returned FROM items"
  );
  const [[claims]] = await db.query(
    "SELECT COUNT(*) total, SUM(status='pending') pending FROM claims"
  );
  res.json({ items, claims });
});

app.get("/api/admin/claims", auth, staff, async (req, res) => {
  const [rows] = await db.query(`
    SELECT c.*, i.title, i.type, i.status item_status,
           u.name claimant, u.email claimant_email
    FROM claims c JOIN items i ON i.id=c.item_id
    JOIN users u ON u.id=c.claimant_id
    ORDER BY c.created_at DESC`);
  res.json(rows);
});

app.patch("/api/admin/claims/:id", auth, staff, async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected"].includes(status))
    return res.status(400).json({ message: "Invalid status" });
  const [claims] = await db.execute("SELECT * FROM claims WHERE id=?", [req.params.id]);
  if (!claims.length) return res.status(404).json({ message: "Claim not found" });
  await db.execute("UPDATE claims SET status=? WHERE id=?", [status, req.params.id]);
  if (status === "approved")
    await db.execute("UPDATE items SET status='returned' WHERE id=?", [claims[0].item_id]);
  res.json({ message: "Claim updated" });
});

app.patch("/api/admin/items/:id/status", auth, staff, async (req, res) => {
  const { status } = req.body;
  if (!["reported", "claimed", "returned", "closed"].includes(status))
    return res.status(400).json({ message: "Invalid item status" });
  await db.execute("UPDATE items SET status=? WHERE id=?", [status, req.params.id]);
  res.json({ message: "Item status updated" });
});

app.get("/api/admin/items", auth, staff, async (_, res) => {
  const [rows] = await db.query(
    `SELECT i.*, u.name reporter, u.email reporter_email
     FROM items i JOIN users u ON u.id=i.user_id ORDER BY i.created_at DESC`
  );
  res.json(rows);
});

// ---- ADMIN-ONLY ROUTE (Example: delete an item) ----
app.delete("/api/admin/items/:id", auth, admin, async (req, res) => {
  await db.execute("DELETE FROM items WHERE id=?", [req.params.id]);
  res.json({ message: "Item deleted by admin" });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError || err.message?.includes("Only JPG"))
    return res.status(400).json({ message: err.message });
  console.error(err);
  res.status(500).json({ message: "Server error" });
});

app.listen(PORT, () => console.log("Campus Lost & Found running at http://localhost:" + PORT));