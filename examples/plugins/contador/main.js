const out = document.getElementById("out");
const count = async () => (await nuedu.nota.leer())?.contenido.match(/\S+/g)?.length ?? 0;
const show = async () => (out.textContent = `${await count()} palabras`);
const insert = async () => {
  await nuedu.nota.insertar(`${await count()} palabras`);
  await show();
};

document.getElementById("add").onclick = insert;
nuedu.ui.comando("insertar", "Insertar recuento", insert);
nuedu.on("nota-abierta", show);
nuedu.on("nota-guardada", show);
show();
