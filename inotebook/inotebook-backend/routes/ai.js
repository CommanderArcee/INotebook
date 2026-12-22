const express = require("express");
const router = express.Router();
const { GoogleGenerativeAI } = require("@google/generative-ai");
const fetchUser = require("../middleware/authLoggedInUser");
const { getRecordsOnUserId } = require("../Services/dbMethods");
const { createRetriever, noteText } = require("../Services/retrieval");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
const retriever = createRetriever(genAI.getGenerativeModel({ model: "gemini-embedding-001" }));
// Summarize a note
router.post("/summarize", fetchUser, async (req, res) => {
    try {
        const { text } = req.body;
        const result = await model.generateContent(
            `Summarize this note in 2-3 concise sentences:\n\n${text}`
        );
        const summary = result.response.text();
        res.json({ summary });
} catch (error) {
    console.log(error);
    res.status(500).json({ error: error.message });
}
});

// Auto-tag a note
router.post("/autotag", fetchUser, async (req, res) => {
    try {
        const { title, description } = req.body;
        const result = await model.generateContent(
            `Based on this note title and description, suggest one short tag (1-2 words max). Return only the tag, nothing else.\n\nTitle: ${title}\nDescription: ${description}`
        );
        const tag = result.response.text().trim();
        res.json({ tag });
    } catch (error) {
        res.status(500).json({ error: "Failed to generate tag" });
    }
});

// Ask your notes (RAG): retrieve the most relevant notes, then answer from those only
router.post("/ask", fetchUser, async (req, res) => {
    try {
        const { question } = req.body;
        if (typeof question !== "string" || !question.trim()) {
            return res.status(400).json({ error: "Question is required" });
        }
        const notes = await getRecordsOnUserId(req.user.UserId);
        if (!notes.length) return res.json({ answer: "You don't have any notes yet.", sources: [] });

        const matches = await retriever.retrieve(question, notes);
        const context = matches.map(({ note }) => noteText(note)).join("\n\n");
        const result = await model.generateContent(
            `Answer the question using only the notes below. If they don't contain the answer, say so.\n\nNotes:\n${context}\n\nQuestion: ${question}`
        );
        res.json({
            answer: result.response.text(),
            sources: matches.map(({ note, score }) => ({ NotesId: note.NotesId, Title: note.Title, score }))
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: "Failed to answer" });
    }
});
// Classify note using fine-tuned DistilBERT model
router.post("/classify", fetchUser, async (req, res) => {
    try {
        const { text } = req.body;
        const response = await fetch(`http://localhost:8000/classify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        const data = await response.json();
        res.json(data);
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: "Classification failed" });
    }
});

module.exports = router;
