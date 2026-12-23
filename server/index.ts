import { app } from './app.ts';

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => console.log(`Safsaf demo bank on http://localhost:${port}`));
