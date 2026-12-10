(() => {
  // src/settings.js
  var sensitivities = {
    high: { name: "High", suspicious: 15, likely: 55 },
    standard: { name: "Standard", suspicious: 25, likely: 65 }
  };

  // src/help.js
  function levelRows() {
    return ["standard", "high"].map((key) => {
      const { name, suspicious, likely } = sensitivities[key];
      return [key === "standard" ? name + " (default)" : name, String(suspicious), String(likely)];
    });
  }
  var body = globalThis.document?.getElementById("help-levels");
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
      })
    );
  }
})();
