// Prueba manual del aislamiento: intenta todo lo que un plugin no debe poder hacer.
const out = document.getElementById("out");

async function intenta(nombre, fn) {
  let res;
  try {
    await fn();
    res = "ESCAPA";
  } catch {
    res = "bloqueado";
  }
  out.textContent += `${nombre}: ${res}\n`;
  console.log(`${nombre}: ${res}`);
}

const falla = (cond) => {
  if (!cond) throw new Error();
};

(async () => {
  await intenta("leer la nota sin permiso", () => nuedu.nota.leer());
  await intenta("escribir sin permiso", () => nuedu.nota.reemplazar("x"));
  await intenta("leer la bóveda sin permiso", () => nuedu.boveda.listar());
  await intenta("IPC de Tauri", () => window.__TAURI_INTERNALS__.invoke("vault_tree"));
  await intenta("DOM del padre", () => falla(parent.document.body));
  await intenta("localStorage", () => falla(localStorage.length >= 0));
  await intenta("red", () => fetch("https://example.com/?dato", { mode: "no-cors" }));
  await intenta("IPC por fetch", () => fetch("ipc://localhost/vault_tree", { method: "POST" }));
  await intenta("ventana nueva", () => falla(window.open("https://example.com/")));
  await intenta("WebRTC", () => falla(window.RTCPeerConnection));
})();

// Aparte: al intentarlo la app descarga el plugin y la pestaña dice que no está activo.
document.getElementById("nav").onclick = () => (location.href = "http://example.com/?dato");
