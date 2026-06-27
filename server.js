require('dotenv').config();

const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// ======================
// SWAGGER
// ======================
const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'DapurKu API',
      version: '1.0.0',
      description: 'API aplikasi resep makanan React Native',
    },
    servers: [{ url: 'http://localhost:5000' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  apis: ['./server.js'],
};

const swaggerSpec = swaggerJsdoc(options);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ======================
// DATABASE
// ======================
// Ganti mysql.createConnection menjadi mysql.createPool
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT),
  ssl: {
    rejectUnauthorized: false       // Pengaturan SSL bawaan Railway kamu tetap aman
  },
  waitForConnections: true,
  connectionLimit: 10,             // Membuka maksimal 10 jalur koneksi otomatis
  queueLimit: 0,
  enableKeepAlive: true,           // Mencegah MySQL memutus koneksi saat sepi request
  keepAliveInitialDelay: 10000
});

// Tes koneksi pool saat server pertama kali menyala
db.query('SELECT 1', (err) => {
  if (err) {
    console.log('Database gagal connect:', err);
  } else {
    console.log('Database berhasil connect menggunakan Pool! 🚀');
  }
});

// ======================
// MIDDLEWARE AUTH
// ======================
// ======================
// MIDDLEWARE AUTH
// ======================
const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'] || req.headers['Authorization']; // Dukung huruf besar/kecil
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token tidak ada atau format salah' });
  }

  const token = authHeader.split(' ')[1];

  jwt.verify(token, process.env.JWT_SECRET || 'rahasia_default', (err, decoded) => {
    if (err) return res.status(403).json({ message: 'Token tidak valid' });
    req.userId = decoded.id;
    next();
  });
};

// ======================
// TEST API
// ======================

/**
 * @swagger
 * /:
 *   get:
 *     summary: Cek status API
 *     tags:
 *       - General
 *     responses:
 *       200:
 *         description: API berjalan
 */
app.get('/', (req, res) => {
  res.send('Backend API berjalan 🚀');
});

// ======================
// GET ALL RECIPES
// ======================

/**
 * @swagger
 * /recipes:
 *   get:
 *     summary: Ambil semua resep
 *     tags:
 *       - Recipes
 *     responses:
 *       200:
 *         description: Berhasil mengambil data resep
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id: { type: integer }
 *                   title: { type: string }
 *                   description: { type: string }
 *                   category: { type: string }
 *                   ingredients: { type: string }
 *                   steps: { type: string }
 *                   image: { type: string }
 *                   user_id: { type: integer }
 *                   created_at: { type: string }
 */
app.get('/recipes', (req, res) => {
  const sql = 'SELECT * FROM recipes ORDER BY id DESC';
  db.query(sql, (err, result) => {
    if (err) return res.status(500).json({ message: 'Gagal mengambil data', error: err });
    res.json(result);
  });
});

// ======================
// GET RECIPES BY USER
// ======================

/**
 * @swagger
 * /recipes/user/{user_id}:
 *   get:
 *     summary: Ambil resep milik user tertentu
 *     tags:
 *       - Recipes
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: user_id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID user
 *     responses:
 *       200:
 *         description: Resep milik user
 *       401:
 *         description: Token tidak ada
 *       403:
 *         description: Token tidak valid
 */
app.get('/recipes/user/:user_id', verifyToken, (req, res) => {
  const user_id = req.params.user_id;
  db.query(
    'SELECT * FROM recipes WHERE user_id=? ORDER BY id DESC',
    [user_id],
    (err, result) => {
      if (err) return res.status(500).json(err);
      res.json(result);
    }
  );
});

// ======================
// GET RECIPE BY ID
// ======================

/**
 * @swagger
 * /recipes/{id}:
 *   get:
 *     summary: Ambil detail resep berdasarkan ID
 *     tags:
 *       - Recipes
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID resep
 *     responses:
 *       200:
 *         description: Detail resep
 *       404:
 *         description: Resep tidak ditemukan
 */
app.get('/recipes/:id', (req, res) => {
  const id = req.params.id;
  db.query('SELECT * FROM recipes WHERE id=?', [id], (err, result) => {
    if (err) return res.status(500).json(err);
    if (result.length === 0) return res.status(404).json({ message: 'Resep tidak ditemukan' });
    res.json(result[0]);
  });
});

// ======================
// TAMBAH RESEP
// ======================

/**
 * @swagger
 * /recipes:
 *   post:
 *     summary: Tambah resep baru
 *     tags:
 *       - Recipes
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, description, category, ingredients, steps]
 *             properties:
 *               title: { type: string, example: "Nasi Goreng" }
 *               description: { type: string, example: "Nasi goreng enak" }
 *               category: { type: string, example: "Makanan Utama" }
 *               ingredients: { type: string, example: "nasi, telur, kecap" }
 *               steps: { type: string, example: "Goreng nasi dengan bumbu" }
 *               image: { type: string, example: "https://..." }
 *               user_id: { type: integer, example: 1 }
 *     responses:
 *       201:
 *         description: Resep berhasil ditambahkan
 *       500:
 *         description: Gagal tambah resep
 */
app.post('/recipes', (req, res) => {
  const { title, description, category, ingredients, steps, image, user_id } = req.body;

  const sql = `
    INSERT INTO recipes (title, description, category, ingredients, steps, image, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `;

  db.query(sql, [title, description, category, ingredients, steps, image, user_id || null], (err, result) => {
    if (err) return res.status(500).json(err);
    res.status(201).json({ message: 'Resep berhasil ditambahkan', id: result.insertId });
  });
});

// ======================
// EDIT RESEP
// ======================

/**
 * @swagger
 * /recipes/{id}:
 *   put:
 *     summary: Edit resep
 *     tags:
 *       - Recipes
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               description: { type: string }
 *               category: { type: string }
 *               ingredients: { type: string }
 *               steps: { type: string }
 *               image: { type: string }
 *     responses:
 *       200:
 *         description: Resep berhasil diupdate
 *       500:
 *         description: Gagal update resep
 */
app.put('/recipes/:id', (req, res) => {
  const id = req.params.id;
  const { title, description, category, ingredients, steps, image } = req.body;

  const sql = `
    UPDATE recipes SET title=?, description=?, category=?, ingredients=?, steps=?, image=?
    WHERE id=?
  `;

  db.query(sql, [title, description, category, ingredients, steps, image, id], (err) => {
    if (err) return res.status(500).json(err);
    res.json({ message: 'Resep berhasil diupdate' });
  });
});

// ======================
// HAPUS RESEP
// ======================

/**
 * @swagger
 * /recipes/{id}:
 *   delete:
 *     summary: Hapus resep
 *     tags:
 *       - Recipes
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Resep berhasil dihapus
 *       500:
 *         description: Gagal hapus resep
 */
app.delete('/recipes/:id', (req, res) => {
  const id = req.params.id;
  db.query('DELETE FROM recipes WHERE id=?', [id], (err) => {
    if (err) return res.status(500).json(err);
    res.json({ message: 'Resep berhasil dihapus' });
  });
});

// ======================
// REGISTER
// ======================

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Register user baru
 *     tags:
 *       - Auth
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [username, email, password]
 *             properties:
 *               username: { type: string, example: "John Doe" }
 *               email: { type: string, example: "john@example.com" }
 *               password: { type: string, example: "password123" }
 *     responses:
 *       200:
 *         description: Register berhasil
 *       400:
 *         description: Email sudah digunakan atau data tidak lengkap
 */
app.post('/register', (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ message: 'Semua data wajib diisi' });
  }

  db.query('SELECT * FROM users WHERE email=?', [email], (err, result) => {
    if (err) return res.status(500).json(err);
    if (result.length > 0) return res.status(400).json({ message: 'Email sudah digunakan' });

    const hash = bcrypt.hashSync(password, 10);
    db.query(
      'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
      [username, email, hash],
      (err) => {
        if (err) return res.status(500).json(err);
        res.json({ message: 'Register berhasil' });
      }
    );
  });
});

// ======================
// LOGIN
// ======================

/**
 * @swagger
 * /login:
 *   post:
 *     summary: Login user
 *     tags:
 *       - Auth
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, example: "john@example.com" }
 *               password: { type: string, example: "password123" }
 *     responses:
 *       200:
 *         description: Login berhasil, token dikembalikan
 *       401:
 *         description: Password salah
 *       404:
 *         description: Email tidak ditemukan
 */
app.post('/login', (req, res) => {
  const { email, password } = req.body;

  db.query('SELECT * FROM users WHERE email=?', [email], (err, result) => {
    if (err) return res.status(500).json(err);
    if (result.length === 0) return res.status(404).json({ message: 'Email tidak ditemukan' });

    const user = result[0];
    const cek = bcrypt.compareSync(password, user.password);
    if (!cek) return res.status(401).json({ message: 'Password salah' });

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login berhasil',
      token,
      user: { id: user.id, username: user.username, email: user.email },
    });
  });
});

// ======================
// UPDATE PROFIL USER
// ======================

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     summary: Update profil user
 *     tags:
 *       - Auth
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username: { type: string, example: "Nama Baru" }
 *     responses:
 *       200:
 *         description: Profil berhasil diupdate
 *       500:
 *         description: Gagal update profil
 */
app.put('/users/:id', (req, res) => {
  const id = req.params.id;
  const { username } = req.body;

  db.query('UPDATE users SET username=? WHERE id=?', [username, id], (err) => {
    if (err) return res.status(500).json(err);
    res.json({ message: 'Profil berhasil diupdate' });
  });
});

// ======================
// SERVER
// ======================
app.listen(process.env.PORT || 5000, () => {
  console.log(`Server berjalan di port ${process.env.PORT || 5000}`);
});