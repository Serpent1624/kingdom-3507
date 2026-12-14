import { copyFile, cp, mkdir } from 'node:fs/promises';

const publish = new URL('./dist/', import.meta.url);
await mkdir(publish, { recursive: true });
for (const file of ['index.html', 'admin.html', 'app.js', 'admin.js', 'response-schema.js', 'styles.css', 'admin.css', 'kvk.css', 'council.css', 'kvk-data.js', 'kvk.js']) {
  await copyFile(new URL(file, import.meta.url), new URL(file, publish));
}
await cp(new URL('./assets/', import.meta.url), new URL('assets/', publish), { recursive: true });
