import "dotenv/config";
import { crearApp } from "./app";

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

crearApp().listen(PORT, () => {
  console.log(`VETRIA backend escuchando en http://localhost:${PORT}`);
});
