import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import http from "http";
import { Server } from "socket.io";
import { fileURLToPath } from "url";
import nodemailer from "nodemailer";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { cvData } from "./data/cvData.js";
import { retrieveRelevantContext } from "./utils/ragRetriever.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, ".env") });

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "gulafsa-portfolio-server" });
});

app.post("/api/chat", async (req, res) => {
  try {
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const history = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message) {
      return res.status(400).json({ error: "Message is required." });
    }
    if (message.length > 1000) {
      return res
        .status(400)
        .json({ error: "Message is too long (max 1000 characters)." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "your_free_gemini_api_key_here") {
      return res.status(503).json({
        error:
          "Free Gemini API key is not configured. Add GEMINI_API_KEY in server/.env",
      });
    }

    const retrievedContext = retrieveRelevantContext(message);

    const systemInstruction = `You are the AI portfolio assistant for Gulafsa Jahan, a Full-Stack MERN & Frontend Developer.
Answer visitor questions strictly using ONLY the provided CV context below.
Rules:
1. Be concise, natural, and professional.
2. Never invent skills, companies, dates, certifications, or projects not present in the CV context.
3. If the requested information is not in the CV context, politely state that it is not mentioned in Gulafsa's CV.
4. Maintain conversation context for follow-up questions.

CV CONTEXT:
${retrievedContext}`;

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      systemInstruction,
    });

    const rawHistory = history
      .slice(0, -1)
      .filter((m) => m.content && (m.role === "user" || m.role === "assistant"))
      .map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      }));

    // Gemini requires the first message in chat history to have role 'user'
    const firstUserIndex = rawHistory.findIndex((m) => m.role === "user");
    const formattedHistory =
      firstUserIndex === -1 ? [] : rawHistory.slice(firstUserIndex);

    const chat = model.startChat({ history: formattedHistory });
    const result = await chat.sendMessage(message);
    const reply = result.response.text();

    res.json({ reply });
  } catch (error) {
    console.error("Chatbot API error:", error);
    res.status(500).json({
      error:
        error?.message ||
        "Failed to generate AI response. Please try again later.",
    });
  }
});

app.post("/api/contact", async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email =
    typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const message =
    typeof req.body?.message === "string" ? req.body.message.trim() : "";

  if (!name || !email || !message) {
    return res
      .status(400)
      .json({ error: "Name, email, and message are required." });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res
      .status(400)
      .json({ error: "Please provide a valid email address." });
  }

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const receiverEmail =
    process.env.CONTACT_RECEIVER_EMAIL || cvData.personal.email;

  if (!smtpUser || !smtpPass) {
    return res.status(503).json({
      error:
        "Email service is not configured. Add SMTP_USER and SMTP_PASS in server/.env",
    });
  }

  try {
    const transporter = process.env.SMTP_HOST
      ? nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 587,
          secure: Number(process.env.SMTP_PORT) === 465,
          auth: { user: smtpUser, pass: smtpPass },
        })
      : nodemailer.createTransport({
          service: "gmail",
          auth: { user: smtpUser, pass: smtpPass },
        });

    await transporter.sendMail({
      from: `"Portfolio Contact" <${smtpUser}>`,
      to: receiverEmail,
      replyTo: email,
      subject: `New Portfolio Message from ${name}`,
      text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b;">
          <h2 style="color: #4f46e5;">New Portfolio Contact Message</h2>
          <p><strong>Name:</strong> ${name}</p>
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Message:</strong></p>
          <div style="padding: 12px; background: #f8fafc; border-left: 4px solid #4f46e5; white-space: pre-wrap;">${message}</div>
        </div>
      `,
    });

    res.json({ success: true, message: "Message sent to email successfully." });
  } catch (error) {
    console.error("Contact email error:", error);
    res.status(500).json({
      error: "Failed to send email. Please check SMTP configuration.",
    });
  }
});

app.get("/api/resume", (_req, res) => {
  const cvPath = path.resolve(
    __dirname,
    "../client/public/Gulafsa_Jahan_CV.pdf"
  );
  res.download(cvPath, "Gulafsa_Jahan_CV.pdf");
});

const CHAT_USERS_FILE = path.resolve(__dirname, "data", "chatUsers.json");

function loadChatUsers() {
  try {
    if (!fs.existsSync(CHAT_USERS_FILE)) return [];
    const raw = fs.readFileSync(CHAT_USERS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveChatUsers(users) {
  fs.writeFileSync(CHAT_USERS_FILE, JSON.stringify(users, null, 2), "utf-8");
}

const ADMIN_USERID = process.env.CHAT_ADMIN_USERID || "admin";
const ADMIN_PASS = process.env.CHAT_ADMIN_PASS || "admin123";
const ADMIN_NAME = process.env.CHAT_ADMIN_NAME || "Gulafsa (Admin)";

app.post("/api/chat-auth/login", (req, res) => {
  const userId =
    typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";

  if (!userId || !password) {
    return res
      .status(400)
      .json({ error: "User ID and password are required." });
  }

  if (userId === ADMIN_USERID && password === ADMIN_PASS) {
    return res.json({
      user: { userId: ADMIN_USERID, name: ADMIN_NAME, role: "admin" },
    });
  }

  const users = loadChatUsers();
  const found = users.find(
    (u) => u.userId === userId && u.password === password
  );
  if (!found) {
    return res.status(401).json({ error: "Invalid User ID or password." });
  }

  res.json({
    user: { userId: found.userId, name: found.name, role: "user" },
  });
});

app.get("/api/chat-auth/users", (req, res) => {
  if (req.headers["x-admin-userid"] !== ADMIN_USERID) {
    return res.status(403).json({ error: "Admin access required." });
  }
  const users = loadChatUsers().map(({ userId, name, createdAt }) => ({
    userId,
    name,
    createdAt,
  }));
  res.json({ users });
});

app.post("/api/chat-auth/users", (req, res) => {
  if (req.headers["x-admin-userid"] !== ADMIN_USERID) {
    return res.status(403).json({ error: "Admin access required." });
  }
  const userId =
    typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password.trim() : "";
  const name =
    typeof req.body?.name === "string" ? req.body.name.trim() : "";

  if (!userId || !password || !name) {
    return res
      .status(400)
      .json({ error: "Name, User ID, and password are required." });
  }
  const strongPassRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
  if (!strongPassRegex.test(password)) {
    return res.status(400).json({
      error:
        "Password must be at least 8 characters and include uppercase, lowercase, number, and special character.",
    });
  }
  if (userId === ADMIN_USERID) {
    return res.status(400).json({ error: "Cannot use reserved admin ID." });
  }

  const users = loadChatUsers();
  if (users.some((u) => u.userId === userId)) {
    return res.status(409).json({ error: "User ID already exists." });
  }

  const newUser = {
    userId,
    password,
    name,
    createdAt: new Date().toISOString(),
  };
  users.push(newUser);
  saveChatUsers(users);

  res.status(201).json({
    user: { userId: newUser.userId, name: newUser.name, createdAt: newUser.createdAt },
  });
});

app.delete("/api/chat-auth/users/:userId", (req, res) => {
  if (req.headers["x-admin-userid"] !== ADMIN_USERID) {
    return res.status(403).json({ error: "Admin access required." });
  }
  const users = loadChatUsers();
  const filtered = users.filter((u) => u.userId !== req.params.userId);
  saveChatUsers(filtered);
  res.json({ success: true });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    methods: ["GET", "POST"],
    credentials: true,
  },
  maxHttpBufferSize: 10e6, // 10 MB for images/files
});

const chatHistory = [];
const MAX_CHAT_HISTORY = 100;
const onlineUsers = new Map();

function broadcastOnlineUsers() {
  const unique = Array.from(
    new Map(
      Array.from(onlineUsers.values()).map((u) => [u.userId, u])
    ).values()
  );
  io.emit("chat:online", unique);
}

io.on("connection", (socket) => {
  socket.emit("chat:history", chatHistory);

  socket.on("chat:join", (user) => {
    if (!user?.userId) return;
    onlineUsers.set(socket.id, {
      userId: user.userId,
      name: user.name,
      role: user.role,
    });
    broadcastOnlineUsers();
  });

  socket.on("chat:typing", ({ userId, name, isTyping }) => {
    if (!userId) return;
    socket.broadcast.emit("chat:typing", { userId, name, isTyping });
  });

  socket.on("chat:message", (payload) => {
    if (!payload || typeof payload !== "object") return;
    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      senderId: payload.senderId || "guest",
      senderName:
        typeof payload.senderName === "string" && payload.senderName.trim()
          ? payload.senderName.trim().slice(0, 40)
          : "Guest",
      senderRole: payload.senderRole === "admin" ? "admin" : "user",
      text: typeof payload.text === "string" ? payload.text.slice(0, 2000) : "",
      fileData: typeof payload.fileData === "string" ? payload.fileData : null,
      fileName: typeof payload.fileName === "string" ? payload.fileName : null,
      fileType: typeof payload.fileType === "string" ? payload.fileType : null,
      fileSize: typeof payload.fileSize === "number" ? payload.fileSize : null,
      replyTo: payload.replyTo || null,
      reactions: {},
      edited: false,
      timestamp: new Date().toISOString(),
    };

    if (!msg.text && !msg.fileData) return;

    chatHistory.push(msg);
    if (chatHistory.length > MAX_CHAT_HISTORY) {
      chatHistory.shift();
    }

    io.emit("chat:message", msg);
  });

  socket.on("chat:delete", ({ messageId, requesterId, requesterRole }) => {
    const idx = chatHistory.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const target = chatHistory[idx];
    if (requesterRole === "admin" || target.senderId === requesterId) {
      chatHistory.splice(idx, 1);
      io.emit("chat:deleted", messageId);
    }
  });

  socket.on("chat:edit", ({ messageId, requesterId, newText }) => {
    const target = chatHistory.find((m) => m.id === messageId);
    if (!target || target.senderId !== requesterId) return;
    const trimmed = typeof newText === "string" ? newText.trim().slice(0, 2000) : "";
    if (!trimmed) return;
    target.text = trimmed;
    target.edited = true;
    io.emit("chat:edited", { messageId, text: trimmed });
  });

  socket.on("chat:react", ({ messageId, userId, emoji }) => {
    const target = chatHistory.find((m) => m.id === messageId);
    if (!target || !userId || !emoji) return;
    if (!target.reactions[emoji]) target.reactions[emoji] = [];
    const exists = target.reactions[emoji].includes(userId);
    if (exists) {
      target.reactions[emoji] = target.reactions[emoji].filter((id) => id !== userId);
      if (target.reactions[emoji].length === 0) delete target.reactions[emoji];
    } else {
      target.reactions[emoji].push(userId);
    }
    io.emit("chat:reacted", { messageId, reactions: target.reactions });
  });

  socket.on("disconnect", () => {
    onlineUsers.delete(socket.id);
    broadcastOnlineUsers();
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
