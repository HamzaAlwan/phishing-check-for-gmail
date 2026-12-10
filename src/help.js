import { sensitivities } from "./settings.js";

// The warning levels come from the rules' own thresholds, so the help page can't drift from them.
export function levelRows() {
  return ["standard", "high"].map((key) => {
    const { name, suspicious, likely } = sensitivities[key];
    return [key === "standard" ? name + " (default)" : name, String(suspicious), String(likely)];
  });
}

const body = globalThis.document?.getElementById("help-levels");
if (body) {
  body.replaceChildren(
    ...levelRows().map((cells) => {
      const row = document.createElement("tr");
      cells.forEach((text, index) => {
        const cell = document.createElement(index === 0 ? "th" : "td");
        if (index === 0) cell.scope = "row";
        cell.textContent = text;
        row.append(cell);
      });
      return row;
    }),
  );
}
