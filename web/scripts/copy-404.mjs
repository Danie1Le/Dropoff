// GitHub Pages answers a path it has no file for with 404.html. A copy of the app there lets a deep link such as
// /Dropoff/orders/1001 open the app, whose router then shows that page (the demo build, npm run build:demo).
import { copyFileSync } from 'node:fs';

copyFileSync('dist-demo/index.html', 'dist-demo/404.html');
