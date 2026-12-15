// Preserve required statuses. Uncertain file lists always run the full gate.
const event = process.env.CI_PIPELINE_EVENT;
const scope = process.argv[2];
const patterns = {
  plugin: /^(?:docs\/[^\n]+|specs\/[^\n]+\.md|[A-Za-z_-]+\.md)$/,
  site: /^(?:[A-Za-z0-9_-]+\.qml|qmldir|specs\/[^\n]+\.md)$/,
};
let files;
try {
  files = JSON.parse(process.env.CI_PIPELINE_FILES || '[]');
} catch {
  files = [];
}
if (event === 'pull_request' && Array.isArray(files) && files.length > 0 &&
    files.length < 500 && files.every(file => typeof file === 'string' &&
      !file.split('/').includes('..') && patterns[scope]?.test(file))) {
  console.log('skip');
}
