from pathlib import Path
import json

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "styles.css").read_text(encoding="utf-8")
javascript = (root / "app.js").read_text(encoding="utf-8")
csv_text = (root / "data.csv").read_text(encoding="utf-8")

html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")
embedded_data = f"<script>window.__INVESTIGATION_CSV__ = {json.dumps(csv_text)};</script>"
html = html.replace('<script src="app.js" defer></script>', f"{embedded_data}\n<script>\n{javascript}\n</script>")

(root / "investigation-notation-standalone.html").write_text(html, encoding="utf-8")
print(root / "investigation-notation-standalone.html")
