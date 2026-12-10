export default function Home() {
  return (
    <main style={{ maxWidth: 640, margin: "80px auto", padding: 24, lineHeight: 1.6 }}>
      <h1>🧐 Shrulik</h1>
      <p>A Claude connector that stops vague prompts, tells you where to be more specific, learns the best way to use each connector, and gets smarter from every result.</p>
      <p>Add it in Claude: <b>Customize → Connectors → Add custom connector</b>, URL:</p>
      <code style={{ background: "#f3f3f3", padding: "6px 10px", borderRadius: 6 }}>https://&lt;this-site&gt;/api/mcp?user=yourname</code>
    </main>
  );
}
