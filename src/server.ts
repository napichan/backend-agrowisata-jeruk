import { app } from "./app.js";
import { PORT } from "./config/app.config.js";

app.listen(PORT, () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`);
});
