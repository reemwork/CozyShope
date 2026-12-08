require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const express = require("express");
const mysql = require("mysql2/promise");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "cozy_shop",
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4"
});

const menu = new Map([
    ["Espresso", 12], ["Cappuccino", 18], ["Spanish Latte", 20], ["Pumpkin Spice Latte", 23],
    ["Iced Americano", 16], ["Iced Matcha Latte", 22], ["Chocolate Brownie", 16], ["Classic Cheesecake", 23]
]);
const allowed = {
    gender: new Set(["female", "male"]),
    language: new Set(["arabic", "english", "french"]),
    subject: new Set(["general", "order", "feedback", "other"]),
    milk: new Set(["", "regular", "skimmed", "coconut"]),
    cup: new Set(["", "paper", "ceramic"])
};
const clean = value => typeof value === "string" ? value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "") : "";
const validName = (value, max = 80) => value.length >= 2 && value.length <= max && /^[\p{L}][\p{L}\p{M} .'-]*$/u.test(value);
const validPhone = value => /^05\d{8}$/.test(value);
const fail = (res, message, status = 400) => res.status(status).json({ message });
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

app.disable("x-powered-by");
app.use(express.json({ limit: "30kb" }));
app.use((req, res, next) => {
    if (req.method === "POST" && (!req.body || typeof req.body !== "object" || Array.isArray(req.body)))
        return fail(res, "Send form data as a JSON object.");
    next();
});
const projectRoot = path.join(__dirname, "..");
app.use("/css", express.static(path.join(projectRoot, "css")));
app.use("/js", express.static(path.join(projectRoot, "js")));
app.use("/media", express.static(path.join(projectRoot, "media")));
app.use(express.static(path.join(projectRoot, "html"), { index: false }));
app.get("/", (_req, res) => res.sendFile(path.join(projectRoot, "html", "index.html")));

app.post("/api/waitlist", async (req, res, next) => {
    const name = clean(req.body.customer_name), phone = clean(req.body.phone);
    const guests = Number(req.body.guests), time = clean(req.body.preferred_time);
    if (!validName(name) || !validPhone(phone) || !Number.isInteger(guests) || guests < 1 || guests > 20 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
        return fail(res, "Enter a valid name, Saudi mobile number, guest count (1-20), and preferred time.");
    try {
        const [result] = await pool.execute("INSERT INTO waiting_list (customer_name, phone, guests, preferred_time) VALUES (?, ?, ?, ?)", [name, phone, guests, time]);
        res.status(201).json({ message: "You have been added to the waiting list.", id: result.insertId });
    } catch (error) { next(error); }
});

app.post("/api/messages", async (req, res, next) => {
    const first = clean(req.body.first_name), last = clean(req.body.last_name), gender = clean(req.body.gender);
    const phone = clean(req.body.mobile), dob = clean(req.body.dob), email = clean(req.body.email).toLowerCase();
    const language = clean(req.body.language), subject = clean(req.body.subject), message = clean(req.body.message);
    const date = new Date(`${dob}T00:00:00Z`);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dob) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === dob && date <= new Date();
    if (!validName(first, 50) || !validName(last, 50) || !allowed.gender.has(gender) || !validPhone(phone) || !validDate ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowed.language.has(language) || !allowed.subject.has(subject) || message.length < 10 || message.length > 1000)
        return fail(res, "Please check every contact field and try again.");
    try {
        const [result] = await pool.execute("INSERT INTO contact_messages (first_name, last_name, gender, mobile, date_of_birth, email, language, subject, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [first, last, gender, phone, dob, email, language, subject, message]);
        res.status(201).json({ message: "Your message has been sent. Thank you!", id: result.insertId });
    } catch (error) { next(error); }
});

app.post("/api/orders", async (req, res, next) => {
    const name = clean(req.body.customer_name), phone = clean(req.body.phone), items = req.body.items;
    if (!validName(name) || !validPhone(phone) || !Array.isArray(items) || items.length < 1 || items.length > 20)
        return fail(res, "Enter a valid name and mobile number and add between 1 and 20 items.");
    const normalized = [];
    for (const item of items) {
        const itemName = clean(item.name), quantity = Number(item.quantity), milk = clean(item.milk || ""), cup = clean(item.cup || "");
        if (!menu.has(itemName) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10 || !allowed.milk.has(milk) || !allowed.cup.has(cup))
            return fail(res, "One or more order items are invalid. Please review your order.");
        normalized.push({ name: itemName, unitPrice: menu.get(itemName), quantity, milk, cup });
    }
    const total = normalized.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [order] = await connection.execute("INSERT INTO orders (customer_name, phone, total_sar) VALUES (?, ?, ?)", [name, phone, total]);
        for (const item of normalized) {
            await connection.execute("INSERT INTO order_items (order_id, product_name, quantity, unit_price_sar, milk_type, cup_type) VALUES (?, ?, ?, ?, ?, ?)", [order.insertId, item.name, item.quantity, item.unitPrice, item.milk || null, item.cup || null]);
        }
        await connection.commit();
        res.status(201).json({ message: `Order #${order.insertId} saved. Total: ${total} SAR.`, id: order.insertId });
    } catch (error) {
        if (connection) await connection.rollback();
        next(error);
    } finally { if (connection) connection.release(); }
});

function requireAdmin(req, res, next) {
    const expectedUser = process.env.ADMIN_USER, expectedPassword = process.env.ADMIN_PASSWORD;
    if (!expectedUser || !expectedPassword) return res.status(503).send("Set ADMIN_USER and ADMIN_PASSWORD in .env to open the data pages.");
    const header = req.headers.authorization || "";
    const decoded = header.startsWith("Basic ") ? Buffer.from(header.slice(6), "base64").toString() : ":";
    const split = decoded.indexOf(":");
    if (split < 0 || decoded.slice(0, split) !== expectedUser || decoded.slice(split + 1) !== expectedPassword) {
        res.set("WWW-Authenticate", 'Basic realm="Cozy Shop data", charset="UTF-8"');
        return res.status(401).send("Administrator sign-in required.");
    }
    next();
}
const adminPage = (title, content) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} | Cozy Shop</title><link rel="stylesheet" href="/css/style.css"></head><body><header><h1>Cozy Shop</h1><p>Saved Data</p></header><nav><a href="/">Home</a><a href="/admin/orders">Orders</a><a href="/admin/waitlist">Waiting List</a><a href="/admin/messages">Messages</a></nav><main><h2 class="page-title">${escapeHtml(title)}</h2>${content}<p><a class="primary-button" href="/">Return to website</a></p></main></body></html>`;
const table = (headers, rows) => `<div class="table-wrap"><table><thead><tr>${headers.map(x => `<th>${escapeHtml(x)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map(row => `<tr>${row.map(x => `<td>${escapeHtml(x)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}">No records yet.</td></tr>`}</tbody></table></div>`;

app.get("/admin/orders", requireAdmin, async (_req, res, next) => {
    try {
        const [rows] = await pool.query("SELECT o.id, o.customer_name, o.phone, o.total_sar, o.created_at, GROUP_CONCAT(CONCAT(i.quantity, ' x ', i.product_name, IF(i.milk_type IS NULL, '', CONCAT(' / ', i.milk_type)), IF(i.cup_type IS NULL, '', CONCAT(' / ', i.cup_type))) ORDER BY i.id SEPARATOR ', ') AS items FROM orders o LEFT JOIN order_items i ON i.order_id = o.id GROUP BY o.id ORDER BY o.created_at DESC LIMIT 200");
        res.send(adminPage("Saved Orders", table(["Order", "Customer", "Mobile", "Items", "Total SAR", "Created"], rows.map(r => [r.id, r.customer_name, r.phone, r.items, r.total_sar, r.created_at]))));
    } catch (error) { next(error); }
});
app.get("/admin/waitlist", requireAdmin, async (_req, res, next) => {
    try { const [rows] = await pool.query("SELECT id, customer_name, phone, guests, preferred_time, created_at FROM waiting_list ORDER BY created_at DESC LIMIT 200");
        res.send(adminPage("Waiting List Entries", table(["ID", "Name", "Mobile", "Guests", "Preferred Time", "Created"], rows.map(r => [r.id, r.customer_name, r.phone, r.guests, r.preferred_time, r.created_at]))));
    } catch (error) { next(error); }
});
app.get("/admin/messages", requireAdmin, async (_req, res, next) => {
    try { const [rows] = await pool.query("SELECT id, first_name, last_name, email, subject, message, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 200");
        res.send(adminPage("Contact Messages", table(["ID", "Name", "Email", "Subject", "Message", "Created"], rows.map(r => [r.id, `${r.first_name} ${r.last_name}`, r.email, r.subject, r.message, r.created_at]))));
    } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
    console.error(error.message);
    const dbUnavailable = (error.code && error.code.startsWith("ER_")) || ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND"].includes(error.code);
    const invalidJson = error.status === 400 || error.type === "entity.parse.failed";
    const statusCode = invalidJson ? 400 : dbUnavailable ? 503 : 500;
    const message = invalidJson ? "Request body must contain valid JSON." : dbUnavailable ? "Database unavailable. Check MySQL is running and the .env settings match." : "The request could not be completed.";
    res.status(statusCode).json({ message });
});

app.listen(PORT, () => console.log(`Cozy Shop is running at http://localhost:${PORT}`));
