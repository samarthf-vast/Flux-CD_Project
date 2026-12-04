const express = require("express");
const mongoose = require("mongoose");

// ---- Config: comes from Kubernetes ConfigMap (non-secret) + Secret (credentials) ----
const PORT = process.env.PORT || 5000;
const APP_ENV = process.env.APP_ENV || "local";
const MONGO_HOST = process.env.MONGO_HOST || "localhost";
const MONGO_PORT = process.env.MONGO_PORT || "27017";
const MONGO_DB = process.env.MONGO_DB || "notesdb";
const MONGO_USER = process.env.MONGO_USER;         // from Secret
const MONGO_PASSWORD = process.env.MONGO_PASSWORD; // from Secret

const auth = MONGO_USER
  ? `${encodeURIComponent(MONGO_USER)}:${encodeURIComponent(MONGO_PASSWORD)}@`
  : "";
const MONGO_URI = `mongodb://${auth}${MONGO_HOST}:${MONGO_PORT}/${MONGO_DB}?authSource=admin`;

// ---- Model ----
const Note = mongoose.model(
  "Note",
  new mongoose.Schema(
    {
      title: { type: String, required: true, trim: true },
      content: { type: String, default: "" },
    },
    { timestamps: true }
  )
);

// ---- App ----
const app = express();
app.use(express.json());

// Health check: used by Kubernetes readiness/liveness probes
app.get("/api/health", (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ status: dbUp ? "ok" : "db-down", env: APP_ENV });
});

// CREATE
app.post("/api/notes", async (req, res) => {
  try {
    const note = await Note.create(req.body);
    res.status(201).json(note);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// READ all
app.get("/api/notes", async (req, res) => {
  const notes = await Note.find().sort({ createdAt: -1 });
  res.json(notes);
});

// READ one
app.get("/api/notes/:id", async (req, res) => {
  try {
    const note = await Note.findById(req.params.id);
    if (!note) return res.status(404).json({ error: "Note not found" });
    res.json(note);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// UPDATE
app.put("/api/notes/:id", async (req, res) => {
  try {
    const note = await Note.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!note) return res.status(404).json({ error: "Note not found" });
    res.json(note);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE
app.delete("/api/notes/:id", async (req, res) => {
  try {
    const note = await Note.findByIdAndDelete(req.params.id);
    if (!note) return res.status(404).json({ error: "Note not found" });
    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- Start: keep retrying DB connection (MongoDB pod may start after backend) ----
async function connectWithRetry() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`[${APP_ENV}] Connected to MongoDB at ${MONGO_HOST}:${MONGO_PORT}/${MONGO_DB}`);
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}. Retrying in 5s...`);
    setTimeout(connectWithRetry, 5000);
  }
}

app.listen(PORT, () => console.log(`[${APP_ENV}] Backend listening on port ${PORT}`));
connectWithRetry();
