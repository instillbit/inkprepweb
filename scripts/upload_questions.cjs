const fs = require('fs');
const readline = require('readline');
const admin = require('firebase-admin');

// Usage (for user-owned Firebase Blaze / Spark project with local serviceAccountKey.json):
//   node scripts/upload_questions.cjs ./data/questions_clean.jsonl [--limit=18000]
// Optional: set FIRESTORE_DATABASE_ID env var if uploading to a named Firestore database.

const serviceAccountPath = process.env.SERVICE_ACCOUNT_KEY || './serviceAccountKey.json';
if (!fs.existsSync(serviceAccountPath)) {
  console.error(`Missing service account key at ${serviceAccountPath}`);
  process.exit(1);
}

const serviceAccount = require(serviceAccountPath);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

const dbId = process.env.FIRESTORE_DATABASE_ID;
const db = dbId ? admin.firestore(admin.app(), dbId) : admin.firestore();

const inputPath = process.argv[2] || './data/questions_clean.jsonl';
const limitArg = process.argv.find((a) => a.startsWith('--limit='));
const MAX_WRITES = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;
const CHECKPOINT_FILE = './upload_checkpoint.json';

let checkpoint = { uploadedCount: 0, subjects: {}, sections: {}, papers: {}, examYears: {} };
if (fs.existsSync(CHECKPOINT_FILE)) {
  checkpoint = JSON.parse(fs.readFileSync(CHECKPOINT_FILE, 'utf8'));
  console.log(`Resuming from index ${checkpoint.uploadedCount}...`);
}

function trackTaxonomy(q) {
  const s = q.subjectSlug;
  if (!checkpoint.subjects[s]) {
    checkpoint.subjects[s] = {
      subjectSlug: s,
      subjectName: q.subjectName,
      sections: {},
      totalQuestions: 0,
      pyqCount: 0,
      topics: {},
    };
  }
  const subj = checkpoint.subjects[s];
  subj.totalQuestions += 1;
  subj.sections[q.section] = true;
  if (q.isPyq) subj.pyqCount += 1;

  const t = q.topicSlug;
  if (!subj.topics[t]) {
    subj.topics[t] = { topicSlug: t, topicName: q.topicName, questionCount: 0, pyqCount: 0 };
  }
  subj.topics[t].questionCount += 1;
  if (q.isPyq) subj.topics[t].pyqCount += 1;

  checkpoint.sections[q.section] = (checkpoint.sections[q.section] || 0) + 1;
  if (q.paper) checkpoint.papers[q.paper] = true;
  if (q.examYear) checkpoint.examYears[q.examYear] = true;
}

async function run() {
  const bulkWriter = db.bulkWriter();
  bulkWriter.onWriteError((err) => err.failedAttempts < 3);

  let seen = 0;
  let writtenThisRun = 0;
  const startOffset = checkpoint.uploadedCount;

  const rl = readline.createInterface({
    input: fs.createReadStream(inputPath, 'utf8'),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    seen++;
    if (seen <= startOffset) continue;
    if (writtenThisRun >= MAX_WRITES) break;

    const doc = JSON.parse(line);
    if (!doc.id) continue;

    trackTaxonomy(doc);
    bulkWriter.set(db.collection('questions').doc(doc.id), doc);
    writtenThisRun++;
    checkpoint.uploadedCount = seen;

    if (writtenThisRun % 1000 === 0) {
      console.log(`Queued ${writtenThisRun} (total: ${seen})...`);
      fs.writeFileSync(CHECKPOINT_FILE, JSON.stringify(checkpoint));
    }
  }

  for (const subj of Object.values(checkpoint.subjects)) {
    const topicList = Object.values(subj.topics).sort((a, b) => a.topicName.localeCompare(b.topicName));
    bulkWriter.set(db.collection('taxonomy_subjects').doc(subj.subjectSlug), {
      subjectSlug: subj.subjectSlug,
      subjectName: subj.subjectName,
      sections: Object.keys(subj.sections),
      totalQuestions: subj.totalQuestions,
      pyqCount: subj.pyqCount,
      topicCount: topicList.length,
      topics: topicList,
    });
  }

  bulkWriter.set(db.collection('metadata').doc('app_stats'), {
    totalQuestions: checkpoint.uploadedCount,
    sections: Object.keys(checkpoint.sections).sort(),
    papers: Object.keys(checkpoint.papers).sort(),
    examYears: Object.keys(checkpoint.examYears)
      .map(Number)
      .sort((a, b) => b - a),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await bulkWriter.close();
  fs.writeFileSync(CHECKPOINT_FILE, JSON.stringify(checkpoint));
  console.log(`Done! Written this run: ${writtenThisRun}. Total uploaded: ${checkpoint.uploadedCount}.`);
}

run().catch(console.error);
