# Campus Lost & Found — BCA Final Year Project

## Features
- Student registration/login using JWT
- Report lost or found items
- Image upload
- Search and filter reports
- Claim/identify an item
- Admin dashboard
- Admin claim approval/rejection
- Returned/closed item workflow
- My Reports page
- MySQL database

## Requirements
- Node.js 18+
- MySQL 8+
- VS Code recommended

## Setup
1. Create the database:
   - Open MySQL Workbench or phpMyAdmin.
   - Run `database.sql`.
2. Copy `.env.example` to `.env` and set your MySQL password.
3. Open terminal in this project folder.
4. Run:
   `npm install`
5. Start:
   `npm start`
6. Open:
   `http://localhost:3000`

## Admin
Email: `admin@campus.local`
Password: `admin@campus.local`

Change the admin password before deploying publicly.

## Suggested project modules for BCA report
1. Authentication Module
2. Lost Item Module
3. Found Item Module
4. Search & Filter Module
5. Claim Management Module
6. Admin Module
7. Image Upload Module
8. Return/Closure Module

## Database tables
- users
- items
- claims
