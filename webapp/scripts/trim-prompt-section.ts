// Marker-based section deletion. Reads the prompt-template, removes everything
// between <!-- DELETE_FROM_HERE --> and the next given closing tag, and writes
// the file back. Used to safely strip sections that contain weird unicode
// characters that block string-based Edits.
import fs from 'fs';

const path = process.argv[2];
const closeTag = process.argv[3];
if (!path || !closeTag) {
  console.error('usage: tsx trim-prompt-section.ts <file> <close-tag>');
  process.exit(1);
}

const content = fs.readFileSync(path, 'utf8');
const startMarker = '<!-- DELETE_FROM_HERE -->';
const startIdx = content.indexOf(startMarker);
if (startIdx === -1) { console.error('start marker not found'); process.exit(1); }
const endIdx = content.indexOf(closeTag, startIdx);
if (endIdx === -1) { console.error('close tag not found'); process.exit(1); }

const before = content.slice(0, startIdx);
const after = content.slice(endIdx);
fs.writeFileSync(path, before + after, 'utf8');
console.log(`removed ${endIdx - startIdx} chars between marker and ${closeTag}`);
