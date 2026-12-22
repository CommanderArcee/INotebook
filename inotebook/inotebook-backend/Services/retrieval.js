// Retrieval step for "Ask your notes": embed notes + question, keep the top-k most similar notes.
const { createHash } = require("crypto");

const BATCH_SIZE = 100; // batchEmbedContents limit per request
const MAX_CACHED = 5000;

const noteText = (note) => `Title: ${note.Title}\nDescription: ${note.Description}`;

const cosineSimilarity = (a, b) => {
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
};

const createRetriever = (embeddingModel) => {
    // Keyed by a hash of the text, so an edited note is embedded again automatically.
    const cache = new Map();
    const keyOf = (text) => createHash("sha256").update(text).digest("hex");

    const embedNotes = async (texts) => {
        const vectors = new Map();
        const missing = new Map();
        for (const text of texts) {
            const key = keyOf(text);
            if (cache.has(key)) vectors.set(key, cache.get(key));
            else missing.set(key, text);
        }
        const entries = [...missing];
        for (let i = 0; i < entries.length; i += BATCH_SIZE) {
            const batch = entries.slice(i, i + BATCH_SIZE);
            const { embeddings } = await embeddingModel.batchEmbedContents({
                requests: batch.map(([, text]) => ({
                    content: { role: "user", parts: [{ text }] },
                    taskType: "RETRIEVAL_DOCUMENT"
                }))
            });
            batch.forEach(([key], j) => {
                vectors.set(key, embeddings[j].values);
                if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
                cache.set(key, embeddings[j].values);
            });
        }
        return texts.map((text) => vectors.get(keyOf(text)));
    };

    const retrieve = async (question, notes, k = 5) => {
        if (!notes.length) return [];
        const noteVectors = await embedNotes(notes.map(noteText));
        const { embedding } = await embeddingModel.embedContent({
            content: { role: "user", parts: [{ text: question }] },
            taskType: "RETRIEVAL_QUERY"
        });
        return notes
            .map((note, i) => ({ note, score: cosineSimilarity(embedding.values, noteVectors[i]) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, k);
    };

    return { retrieve };
};

module.exports = { createRetriever, cosineSimilarity, noteText };
