const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const app = express();
const db = new Database("library.db");
// สร้างโฟลเดอร์เก็บรูปปกหนังสือ
const uploadDir = path.join(__dirname, "public", "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

// ตั้งค่าการอัปโหลดรูป
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {
    const extensions = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp"
    };

    const ext = extensions[file.mimetype];

    cb(
      null,
      `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`
    );
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return cb(new Error("รองรับเฉพาะไฟล์ JPG, PNG และ WEBP"));
    }

    cb(null, true);
  }
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// สร้างตารางฐานข้อมูล
db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT
  );

  CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL,
    member_id INTEGER NOT NULL,
    borrow_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    return_date TEXT,
    status TEXT NOT NULL DEFAULT 'borrowed',
    FOREIGN KEY (book_id) REFERENCES books(id),
    FOREIGN KEY (member_id) REFERENCES members(id)
  );
`);

// เพิ่มช่องเก็บชื่อไฟล์รูปปกให้ฐานข้อมูลเดิม
const bookColumns = db.prepare("PRAGMA table_info(books)").all();

if (!bookColumns.some(column => column.name === "cover")) {
  db.exec("ALTER TABLE books ADD COLUMN cover TEXT");
}

// ดูรายการหนังสือ
app.get("/api/books", (req, res) => {
  const books = db.prepare(`
    SELECT b.*,
    b.quantity - (
      SELECT COUNT(*) FROM loans l
      WHERE l.book_id = b.id AND l.status = 'borrowed'
    ) AS available
    FROM books b
  `).all();

  res.json(books);
});

// เพิ่มหนังสือพร้อมรูปปก
app.post("/api/books", upload.single("cover"), (req, res) => {
  const title = String(req.body.title || "").trim();
  const author = String(req.body.author || "").trim();
  const quantity = Number(req.body.quantity);

  if (
    !title ||
    !author ||
    !Number.isInteger(quantity) ||
    quantity < 1
  ) {
    if (req.file) fs.unlink(req.file.path, () => {});

    return res.status(400).json({
      message: "กรุณากรอกข้อมูลหนังสือให้ถูกต้อง"
    });
  }

  const cover = req.file
    ? `/uploads/${req.file.filename}`
    : null;

  const result = db.prepare(`
    INSERT INTO books (title, author, quantity, cover)
    VALUES (?, ?, ?, ?)
  `).run(title, author, quantity, cover);

  res.json({
    message: "เพิ่มหนังสือสำเร็จ",
    id: result.lastInsertRowid
  });
});

// ลบหนังสือ
app.delete("/api/books/:id", (req, res) => {
  const id = Number(req.params.id);

  const book = db.prepare(
    "SELECT * FROM books WHERE id = ?"
  ).get(id);

  if (!book) {
    return res.status(404).json({
      message: "ไม่พบหนังสือ"
    });
  }

  const loan = db.prepare(`
    SELECT id FROM loans
    WHERE book_id = ? AND status = 'borrowed'
  `).get(id);

  if (loan) {
    return res.status(400).json({
      message: "ไม่สามารถลบหนังสือที่กำลังถูกยืมได้"
    });
  }

  db.prepare("DELETE FROM books WHERE id = ?").run(id);

  res.json({ message: "ลบหนังสือสำเร็จ" });
});

// ดูสมาชิก
app.get("/api/members", (req, res) => {
  res.json(db.prepare("SELECT * FROM members").all());
});

// เพิ่มสมาชิก
app.post("/api/members", (req, res) => {
  const { name, phone } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({
      message: "กรุณากรอกชื่อสมาชิก"
    });
  }

  const result = db.prepare(`
    INSERT INTO members (name, phone)
    VALUES (?, ?)
  `).run(name.trim(), phone || "");

  res.json({
    message: "เพิ่มสมาชิกสำเร็จ",
    id: result.lastInsertRowid
  });
});

// ดูประวัติการยืม-คืน
app.get("/api/loans", (req, res) => {
  const loans = db.prepare(`
    SELECT loans.*,
      books.title AS book_title,
      members.name AS member_name
    FROM loans
    JOIN books ON loans.book_id = books.id
    JOIN members ON loans.member_id = members.id
    ORDER BY loans.id DESC
  `).all();

  res.json(loans);
});

// ยืมหนังสือ
app.post("/api/borrow", (req, res) => {
  const { book_id, member_id, due_date } = req.body;

  if (!Number.isInteger(book_id) ||
      !Number.isInteger(member_id) ||
      !due_date) {
    return res.status(400).json({
      message: "กรุณากรอกข้อมูลการยืมให้ครบ"
    });
  }

  const book = db.prepare(
    "SELECT * FROM books WHERE id = ?"
  ).get(book_id);

  const member = db.prepare(
    "SELECT * FROM members WHERE id = ?"
  ).get(member_id);

  if (!book || !member) {
    return res.status(404).json({
      message: "ไม่พบหนังสือหรือสมาชิก"
    });
  }

  const borrowed = db.prepare(`
    SELECT COUNT(*) AS total
    FROM loans
    WHERE book_id = ? AND status = 'borrowed'
  `).get(book_id).total;

  if (borrowed >= book.quantity) {
    return res.status(400).json({
      message: "หนังสือเล่มนี้ถูกยืมหมดแล้ว"
    });
  }

  const today = new Date().toISOString().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(due_date) ||
      due_date <= today) {
    return res.status(400).json({
      message: "วันกำหนดคืนต้องเป็นวันที่หลังวันยืม"
    });
  }

  db.prepare(`
    INSERT INTO loans
    (book_id, member_id, borrow_date, due_date)
    VALUES (?, ?, ?, ?)
  `).run(book_id, member_id, today, due_date);

  res.json({ message: "ยืมหนังสือสำเร็จ" });
});

// คืนหนังสือ
app.post("/api/return/:id", (req, res) => {
  const id = Number(req.params.id);

  const loan = db.prepare(`
    SELECT * FROM loans
    WHERE id = ? AND status = 'borrowed'
  `).get(id);

  if (!loan) {
    return res.status(404).json({
      message: "ไม่พบรายการยืม หรือคืนไปแล้ว"
    });
  }

  const today = new Date().toISOString().slice(0, 10);

  db.prepare(`
    UPDATE loans
    SET status = 'returned', return_date = ?
    WHERE id = ?
  `).run(today, id);

  res.json({ message: "คืนหนังสือสำเร็จ" });
});

// จัดการข้อผิดพลาดจากการอัปโหลดรูป
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        message: "รูปภาพต้องมีขนาดไม่เกิน 5 MB"
      });
    }
  }

  if (err) {
    return res.status(400).json({
      message: err.message || "อัปโหลดรูปไม่สำเร็จ"
    });
  }

  next();
});

// เปิดเซิร์ฟเวอร์
const PORT = 3000;

app.listen(PORT, () => {
  console.log(`Library System: http://localhost:${PORT}`);
});
