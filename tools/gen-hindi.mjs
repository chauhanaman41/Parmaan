// Writes a UTF-8 layout file for the Hindi sample PNGs (1000x1400).
// render-hindi.ps1 runs this, then draws with System.Drawing + Nirmala UI.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, SAMPLES_DIR } from '../src/config.mjs';

const doc = (file, lines) => ({ file: join(SAMPLES_DIR, file), lines });

const documents = [
  doc('hindi_stmt/loan_application_hi.png', [
    { text: 'ऋण आवेदन पत्र', x: 40, y: 40, size: 34 },
    { text: 'आवेदक का नाम: राजेश कुमार वर्मा', x: 40, y: 110, size: 22 },
    { text: 'पैन: CDEPV5678K', x: 40, y: 150, size: 22 },
    { text: 'जन्म तिथि: 23/07/1992', x: 40, y: 190, size: 22 },
    { text: 'ऋण राशि: ₹8,00,000', x: 40, y: 230, size: 22 },
    { text: 'उद्देश्य: वाहन', x: 40, y: 270, size: 22 },
    { text: 'मासिक आय: ₹60,000', x: 40, y: 310, size: 22 },
    { text: 'नियोक्ता: अमर ट्रेडर्स', x: 40, y: 350, size: 22 },
    { text: 'घोषित ईएमआई: ₹0', x: 40, y: 390, size: 22 },
    { text: 'आवेदन तिथि: 18/12/2026', x: 40, y: 430, size: 22 },
  ]),
  doc('hindi_stmt/bank_statement_hi.png', [
    { text: 'बैंक स्टेटमेंट', x: 40, y: 40, size: 32 },
    { text: 'खाता धारक: राजेश वर्मा', x: 40, y: 100, size: 20 },
    { text: 'खाता संख्या: 30987654321', x: 40, y: 132, size: 20 },
    { text: 'बैंक: भारतीय स्टेट बैंक', x: 40, y: 164, size: 20 },
    { text: 'अवधि: 01/09/2026 से 30/11/2026', x: 40, y: 196, size: 20 },
    { text: 'प्रारंभिक शेष: ₹12,450', x: 40, y: 228, size: 20 },
    { text: 'दिनांक      विवरण                  प्रकार     राशि', x: 40, y: 280, size: 18 },
    { text: '03/09/2026  वेतन - अमर ट्रेडर्स     जमा       45,000', x: 40, y: 315, size: 17 },
    { text: '05/09/2026  किराया भुगतान            निकासी    12,000', x: 40, y: 345, size: 17 },
    { text: '10/09/2026  बिजली बिल               निकासी    1,850', x: 40, y: 375, size: 17 },
    { text: '15/09/2026  एटीएम निकासी             निकासी    5,000', x: 40, y: 405, size: 17 },
    { text: '03/10/2026  वेतन - अमर ट्रेडर्स     जमा       45,000', x: 40, y: 435, size: 17 },
    { text: '05/10/2026  किराया भुगतान            निकासी    12,000', x: 40, y: 465, size: 17 },
    { text: '12/10/2026  स्कूल फीस               निकासी    3,200', x: 40, y: 495, size: 17 },
    { text: '20/10/2026  एटीएम निकासी             निकासी    6,000', x: 40, y: 525, size: 17 },
    { text: '03/11/2026  वेतन - अमर ट्रेडर्स     जमा       45,000', x: 40, y: 555, size: 17 },
    { text: '05/11/2026  किराया भुगतान            निकासी    12,000', x: 40, y: 585, size: 17 },
    { text: '18/11/2026  चिकित्सा बिल            निकासी    4,200', x: 40, y: 615, size: 17 },
    { text: 'समापन शेष: ₹91,200', x: 40, y: 670, size: 20 },
  ]),
  doc('hindi_notice/legal_notice_hi.png', [
    { text: 'विधिक नोटिस', x: 40, y: 40, size: 34 },
    { text: 'प्रेषक: आशा फाइनेंस प्राइवेट लिमिटेड', x: 40, y: 110, size: 22 },
    { text: 'प्राप्तकर्ता: राजेश कुमार वर्मा', x: 40, y: 150, size: 22 },
    { text: 'नोटिस तिथि: 10/12/2026', x: 40, y: 190, size: 22 },
    { text: 'विषय: ऋण चुकौती की मांग', x: 40, y: 230, size: 22 },
    { text: 'मांगें:', x: 40, y: 290, size: 22 },
    { text: '1. ₹2,50,000 की बकाया राशि का भुगतान', x: 60, y: 330, size: 20 },
    { text: '2. 15 दिनों के भीतर भुगतान न करने पर विधिक कार्रवाई की जाएगी', x: 60, y: 370, size: 20 },
    { text: 'अंतिम तिथि: 25/12/2026', x: 40, y: 430, size: 22 },
    { text: 'मांगी गई राशि: ₹2,50,000', x: 40, y: 470, size: 22 },
  ]),
];

mkdirSync(SAMPLES_DIR, { recursive: true });
const out = { documents };
writeFileSync(join(DATA_DIR, 'hindi-layout.json'), JSON.stringify(out, null, 2), 'utf8');
console.log('hindi-layout.json written:', documents.map((d) => d.file).join(', '));
