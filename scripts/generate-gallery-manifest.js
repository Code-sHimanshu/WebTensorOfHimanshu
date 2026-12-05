const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '..');
const galleryDirectory = path.join(projectRoot, 'assets', 'gallery', 'highlights');
const manifestPath = path.join(projectRoot, 'gallery-manifest.json');
const galleryPath = 'assets/gallery/highlights/';
const supportedImage = /\.(?:jpe?g|png|gif|webp)$/i;

if (!fs.existsSync(galleryDirectory)) {
  throw new Error(`Gallery image folder not found: ${galleryDirectory}`);
}

const previousManifest = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : [];
if (!Array.isArray(previousManifest) || previousManifest.some(item =>
  !item || item.type !== 'image' || typeof item.src !== 'string'
)) {
  throw new Error(`Gallery manifest has an invalid format: ${manifestPath}`);
}

const previousOrder = new Map(previousManifest.map((item, index) => {
  if (!item.src.startsWith(galleryPath)) {
    throw new Error(`Gallery manifest contains an unsupported image path: ${item.src}`);
  }
  return [decodeURIComponent(item.src.slice(galleryPath.length)), index];
}));
const trackedFiles = new Set(execFileSync(
  'git',
  ['ls-files', '--', galleryPath],
  { cwd: projectRoot, encoding: 'utf8' }
).trim().split(/\r?\n/).filter(Boolean));

const images = fs.readdirSync(galleryDirectory, { withFileTypes: true })
  .filter(entry => entry.isFile() && supportedImage.test(entry.name))
  .map(entry => {
    const filePath = path.join(galleryDirectory, entry.name);
    const stats = fs.statSync(filePath);
    const relativePath = `${galleryPath}${entry.name}`;

    return {
      fileName: entry.name,
      isNew: !previousOrder.has(entry.name) || !trackedFiles.has(relativePath),
      modifiedAt: stats.mtimeMs,
      createdAt: stats.birthtimeMs
    };
  })
  .sort((left, right) => {
    if (left.isNew !== right.isNew) return Number(right.isNew) - Number(left.isNew);
    if (!left.isNew) return previousOrder.get(left.fileName) - previousOrder.get(right.fileName);

    return right.createdAt - left.createdAt ||
      right.modifiedAt - left.modifiedAt ||
      path.parse(left.fileName).name.localeCompare(
        path.parse(right.fileName).name,
        undefined,
        { numeric: true, sensitivity: 'base' }
      );
  })
  .map(({ fileName }) => {
    const photoName = path.basename(fileName, path.extname(fileName))
      .replace(/[_-]+/g, ' ')
      .trim();

    return {
      type: 'image',
      src: `${galleryPath}${encodeURIComponent(fileName)}`,
      caption: photoName ? `Photo ${photoName}` : 'Gallery photo'
    };
  });

if (images.length === 0) {
  throw new Error(`No supported images found in ${galleryDirectory}`);
}

fs.writeFileSync(manifestPath, `${JSON.stringify(images, null, 2)}\n`);
console.log(`Generated ${images.length} gallery entries in ${path.relative(projectRoot, manifestPath)}`);
