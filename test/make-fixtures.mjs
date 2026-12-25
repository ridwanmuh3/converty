import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { jsPDF } from 'jspdf';
import {
	AlignmentType,
	Document,
	ExternalHyperlink,
	Footer,
	Header,
	HeadingLevel,
	ImageRun,
	PageBreak,
	PageNumber,
	Packer,
	Paragraph,
	TextRun,
	Table,
	TableRow,
	TableCell,
	VerticalMergeType,
	WidthType
} from 'docx';
import { unzipSync, zipSync } from 'fflate';
import * as XLSX from 'xlsx';

const out = join(process.cwd(), 'test', 'fixtures');
await mkdir(out, { recursive: true });

/* ---------- JPEG and MP4 fixtures (need ffmpeg; skipped when absent) ---------- */
{
	try {
		const run = (args) =>
			execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'ignore' });
		run([
			'-f',
			'lavfi',
			'-i',
			'color=c=orange:s=1200x800',
			'-frames:v',
			'1',
			join(out, 'photo.jpg')
		]);
		// A noisy image has real detail, so compression has something to remove.
		run([
			'-f',
			'lavfi',
			'-i',
			'color=c=orange:s=1200x800,noise=alls=32:allf=t',
			'-frames:v',
			'1',
			'-q:v',
			'2',
			join(out, 'noisy.jpg')
		]);
		// MP3-in-MP4 keeps the fixture decodable in browsers without AAC support.
		run([
			'-f',
			'lavfi',
			'-i',
			'sine=frequency=440:duration=2',
			'-c:a',
			'libmp3lame',
			'-b:a',
			'64k',
			join(out, 'clip.mp4')
		]);
	} catch {
		console.warn('ffmpeg unavailable — photo.jpg and clip.mp4 were not generated');
	}
}

/* ---------- PDF with a text layer and a simple table ---------- */
{
	const doc = new jsPDF({ unit: 'mm', format: 'a4' });
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(18);
	doc.text('Quarterly report', 20, 22);

	doc.setFont('helvetica', 'normal');
	doc.setFontSize(11);
	doc.text('This document exists to verify the PDF text extraction pipeline.', 20, 34);
	doc.text('It has two pages, a heading, and a four-column table of figures.', 20, 40);

	const columns = [20, 70, 110, 150];
	const rows = [
		['Region', 'Q1', 'Q2', 'Q3'],
		['North', '1200', '1350', '1410'],
		['South', '980', '1010', '1180'],
		['East', '1540', '1600', '1720'],
		['West', '760', '820', '905']
	];

	let y = 56;
	for (const row of rows) {
		row.forEach((cell, index) => doc.text(cell, columns[index], y));
		y += 9;
	}

	doc.addPage();
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(14);
	doc.text('Method notes', 20, 24);
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(11);
	doc.text('Figures are rounded and reconciled at the end of each quarter.', 20, 34);
	doc.text('Second page text is used to verify page breaks in the Word output.', 20, 40);

	await writeFile(join(out, 'report.pdf'), Buffer.from(doc.output('arraybuffer')));
}

/* ---------- Two-column PDF: a gutter, no table ---------- */
{
	const doc = new jsPDF({ unit: 'pt', format: 'a4' });
	const width = doc.internal.pageSize.getWidth();
	const margin = 32;
	const gutter = 28;
	const column = (width - margin * 2 - gutter) / 2;
	const leftX = margin;
	const rightX = margin + column + gutter;

	doc.setFont('helvetica', 'bold');
	doc.setFontSize(16);
	doc.text('Annual review', width / 2, 56, { align: 'center' });

	doc.setFontSize(10);
	doc.setFont('helvetica', 'normal');
	const left = [
		'This column carries the narrative of the year,',
		'set in a measure narrow enough that the reader',
		'follows one idea at a time before moving right',
		'for the figures that support it.',
		'',
		'The extraction has to keep the two streams',
		'apart, because interleaving them turns two tidy',
		'paragraphs into one unreadable run of sentences.',
		'',
		...Array.from(
			{ length: 6 },
			(_, index) => `The commentary continues at line ${index + 1} below.`
		)
	];
	const right = [
		'Revenue rose by eleven percent against a flat',
		'market, and the margin held at the level the',
		'board agreed in the spring.',
		'',
		'Headcount stayed flat while output grew, which',
		'is the result the plan predicted, so the report',
		'says so plainly.',
		'',
		...Array.from({ length: 6 }, (_, index) => `The summary continues at line ${index + 1} below.`)
	];

	let y = 96;
	for (const line of left) {
		if (line) doc.text(line, leftX, y);
		y += 15;
	}
	y = 96;
	for (const line of right) {
		if (line) doc.text(line, rightX, y);
		y += 15;
	}

	await writeFile(join(out, 'two-column.pdf'), Buffer.from(doc.output('arraybuffer')));
}

/* ---------- PDF with no text layer (simulated scan) ---------- */
{
	const doc = new jsPDF({ unit: 'mm', format: 'a4' });
	doc.setFillColor(210, 214, 219);
	doc.rect(20, 20, 170, 240, 'F');
	await writeFile(join(out, 'scan.pdf'), Buffer.from(doc.output('arraybuffer')));
}

/* ---------- DOCX: geometry, styles, lists, header/footer fields ---------- */
{
	const document = new Document({
		sections: [
			{
				properties: {
					page: {
						size: { width: 11906, height: 16838 }, // A4 in twips
						margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
					}
				},
				headers: {
					default: new Header({
						children: [
							new Paragraph({
								alignment: AlignmentType.RIGHT,
								children: [new TextRun({ text: 'Confidential draft', italics: true, size: 18 })]
							})
						]
					})
				},
				footers: {
					default: new Footer({
						children: [
							new Paragraph({
								alignment: AlignmentType.CENTER,
								children: [
									new TextRun({ text: 'Page ', size: 16 }),
									new TextRun({ children: [PageNumber.CURRENT], size: 16 }),
									new TextRun({ text: ' of ', size: 16 }),
									new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16 })
								]
							})
						]
					})
				},
				children: [
					new Paragraph({ heading: HeadingLevel.HEADING_1, text: 'Project update' }),
					new Paragraph({
						alignment: AlignmentType.JUSTIFIED,
						children: [
							new TextRun('This is a paragraph with '),
							new TextRun({ text: 'bold text', bold: true }),
							new TextRun(', '),
							new TextRun({ text: 'red text', color: 'C00000' }),
							new TextRun(', '),
							new TextRun({ text: 'underlined text', underline: {} }),
							new TextRun(' and normal text to check inline handling against the source styling.')
						]
					}),
					new Paragraph({ text: 'A short list follows.', spacing: { after: 120 } }),
					new Paragraph({ text: 'First action item', bullet: { level: 0 } }),
					new Paragraph({ text: 'Second action item', bullet: { level: 0 } }),
					new Table({
						width: { size: 100, type: WidthType.PERCENTAGE },
						rows: [
							new TableRow({
								tableHeader: true,
								children: [
									new TableCell({ children: [new Paragraph('Owner')] }),
									new TableCell({ children: [new Paragraph('Status')] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('Design')] }),
									new TableCell({ children: [new Paragraph('Done')] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('Build')] }),
									new TableCell({ children: [new Paragraph('In progress')] })
								]
							})
						]
					})
				]
			}
		]
	});

	await writeFile(join(out, 'letter.docx'), await Packer.toBuffer(document));
}

/* ---------- DOCX: merged cells, hyperlink target, in-paragraph page break ---------- */
{
	const document = new Document({
		sections: [
			{
				properties: {
					page: {
						size: { width: 11906, height: 16838 },
						margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
					}
				},
				children: [
					new Paragraph({
						children: [
							new TextRun('Read the '),
							new ExternalHyperlink({
								link: 'https://example.com/quarterly-report',
								children: [new TextRun('full report')]
							}),
							new TextRun(' for the figures behind this table.')
						]
					}),
					new Table({
						width: { size: 100, type: WidthType.PERCENTAGE },
						rows: [
							new TableRow({
								tableHeader: true,
								children: [
									new TableCell({ columnSpan: 4, children: [new Paragraph('Merged header')] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ columnSpan: 2, children: [new Paragraph('Overview')] }),
									new TableCell({
										verticalMerge: VerticalMergeType.RESTART,
										children: [new Paragraph('Spanning label')]
									}),
									new TableCell({ children: [new Paragraph('Alpha')] })
								]
							}),
							// Word leaves the merged text in the continuation cells, so a
							// parser that fails to absorb them draws it once per row.
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('North')] }),
									new TableCell({ children: [new Paragraph('1200')] }),
									new TableCell({
										verticalMerge: VerticalMergeType.CONTINUE,
										children: [new Paragraph('Spanning label')]
									}),
									new TableCell({ children: [new Paragraph('Gamma')] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('South')] }),
									new TableCell({ children: [new Paragraph('1400')] }),
									new TableCell({
										verticalMerge: VerticalMergeType.CONTINUE,
										children: [new Paragraph('Spanning label')]
									}),
									new TableCell({ children: [new Paragraph('Zeta')] })
								]
							})
						]
					}),
					// A page break at the end of a paragraph must not leave a blank
					// line behind on the page it opened.
					new Paragraph({
						children: [new TextRun('End of the first page.'), new PageBreak()]
					}),
					new Paragraph('Start of the second page.')
				]
			}
		]
	});

	const packed = unzipSync(new Uint8Array(await Packer.toBuffer(document)));
	const documentXml = new TextDecoder()
		.decode(packed['word/document.xml'])
		// ECMA-376: bare <w:vMerge/> means "continue"; Word never writes the
		// explicit val="continue" the library emits.
		.replace(/<w:vMerge w:val="continue"\/>/g, '<w:vMerge/>');
	packed['word/document.xml'] = new TextEncoder().encode(documentXml);
	await writeFile(join(out, 'merged.docx'), zipSync(packed));
}

/* ---------- DOCX: images inside a cell, nested table, header band, over-tall image ---------- */
{
	const cellPng = solidPng(120, 80, [30, 140, 220]);
	const headerPng = solidPng(60, 30, [220, 90, 30]);
	// 1400 px tall at 96 dpi is 370 mm — taller than any A4 content box, which is
	// exactly the size that used to be drawn straight past the bottom margin.
	const tallPng = solidPng(40, 1400, [90, 200, 90]);

	const document = new Document({
		sections: [
			{
				properties: {
					page: {
						size: { width: 11906, height: 16838 },
						margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
					}
				},
				headers: {
					default: new Header({
						children: [
							new Paragraph({
								children: [
									new ImageRun({
										type: 'png',
										data: headerPng,
										transformation: { width: 60, height: 30 }
									}),
									new TextRun('Company logo')
								]
							}),
							// A table in the running band used to be skipped whole.
							new Table({
								rows: [
									new TableRow({
										children: [
											new TableCell({ children: [new Paragraph('Header col A')] }),
											new TableCell({ children: [new Paragraph('Header col B')] })
										]
									})
								]
							})
						]
					})
				},
				children: [
					new Paragraph({ text: 'Illustrated report' }),
					new Table({
						width: { size: 100, type: WidthType.PERCENTAGE },
						rows: [
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('Diagram')] }),
									new TableCell({
										children: [
											new Paragraph({
												children: [
													new ImageRun({
														type: 'png',
														data: cellPng,
														transformation: { width: 120, height: 80 }
													})
												]
											})
										]
									})
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph('Breakdown')] }),
									new TableCell({
										children: [
											new Paragraph('Nested table follows'),
											new Table({
												rows: [
													new TableRow({
														children: [
															new TableCell({ children: [new Paragraph('Inner A')] }),
															new TableCell({ children: [new Paragraph('Inner B')] })
														]
													})
												]
											}),
											new Paragraph('Nested table above')
										]
									})
								]
							})
						]
					}),
					new Paragraph({
						children: [
							new ImageRun({
								type: 'png',
								data: tallPng,
								transformation: { width: 40, height: 1400 }
							})
						]
					})
				]
			}
		]
	});

	await writeFile(join(out, 'images.docx'), await Packer.toBuffer(document));
}

/* ---------- DOCX: an image inside the header band ---------- */
{
	// The header keeps its own relationships part, exactly as Word writes it:
	// the renderer must be handed the image by the parser, not re-resolve it.
	const png = solidPng(60, 30, [220, 90, 30]);
	const document = new Document({
		sections: [
			{
				properties: {
					page: {
						size: { width: 11906, height: 16838 },
						margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
					}
				},
				headers: {
					default: new Header({
						children: [
							new Paragraph({
								children: [
									new ImageRun({
										type: 'png',
										data: png,
										transformation: { width: 60, height: 30 }
									}),
									new TextRun('Company logo')
								]
							})
						]
					})
				},
				children: [
					new Paragraph({ text: 'Header image report' }),
					new Paragraph({
						children: [
							new ImageRun({
								type: 'png',
								data: solidPng(120, 80, [30, 140, 220]),
								transformation: { width: 120, height: 80 }
							})
						]
					})
				]
			}
		]
	});

	await writeFile(join(out, 'header-image.docx'), await Packer.toBuffer(document));
}

/* ---------- DOCX: an image jsPDF cannot decode (must surface a notice) ---------- */
{
	const whole = solidPng(120, 80, [40, 90, 160]);
	// A valid PNG signature with the IDAT payload cut short: parseDocx accepts it
	// on the signature alone, and jsPDF's inflater is what rejects it.
	const broken = whole.subarray(0, 60);
	const document = new Document({
		sections: [
			{
				properties: {
					page: {
						size: { width: 11906, height: 16838 },
						margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
					}
				},
				children: [
					new Paragraph({ text: 'Undecodable image ahead' }),
					new Paragraph({
						children: [
							new ImageRun({
								type: 'png',
								data: broken,
								transformation: { width: 120, height: 80 }
							})
						]
					}),
					new Paragraph({ text: 'Text after the image' })
				]
			}
		]
	});
	await writeFile(join(out, 'broken-image.docx'), await Packer.toBuffer(document));
}

/* ---------- XLSX ---------- */
{
	const workbook = XLSX.utils.book_new();
	const sheet = XLSX.utils.aoa_to_sheet([
		['Product', 'Units', 'Revenue'],
		['Notebook', 42, 1260],
		['Pen', 310, 620],
		['Lamp', 18, 900],
		['Chair', 7, 1400]
	]);
	XLSX.utils.book_append_sheet(workbook, sheet, 'Sales');
	await writeFile(
		join(out, 'data.xlsx'),
		XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
	);
}

/* ---------- PNG ---------- */
{
	const png = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAYUlEQVR4nO3PQQkAIADAQAVza3VD+DiEXYJtjn3Gz5YOeNWA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaAdgHQ8AH7Ze++yQAAAABJRU5ErkJggg==',
		'base64'
	);
	await writeFile(join(out, 'pixel.png'), png);
}

/* ---------- Landscape + portrait PNGs, to prove page order ---------- */
function crc32(buffer) {
	let crc = 0xffffffff;
	for (const byte of buffer) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function solidPng(width, height, [red, green, blue]) {
	const stride = width * 4 + 1;
	const raw = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y += 1) {
		const row = y * stride;
		for (let x = 0; x < width; x += 1) {
			const offset = row + 1 + x * 4;
			raw[offset] = red;
			raw[offset + 1] = green;
			raw[offset + 2] = blue;
			raw[offset + 3] = 255;
		}
	}
	const chunk = (type, data) => {
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(crc32(body));
		return Buffer.concat([length, body, crc]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 6;
	return Buffer.concat([
		Buffer.from('89504e470d0a1a0a', 'hex'),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw)),
		chunk('IEND', Buffer.alloc(0))
	]);
}

{
	await writeFile(join(out, 'wide.png'), solidPng(300, 120, [200, 80, 60]));
	await writeFile(join(out, 'tall.png'), solidPng(120, 300, [60, 100, 200]));
}

/* ---------- HEIC photo ---------- */
{
	// No HEIC encoder ships with this environment (ffmpeg has no libx265, and
	// ImageMagick has no HEIC write coder), so the bytes of a 1600 × 1200 HEIC
	// produced once with libheif are inlined: the fixture must exist on every
	// machine the suite runs on, offline and deterministically.
	const heic = Buffer.from(
		'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVhtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABw' +
			'aWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABfAABAAAAAAAAAugAAAAjaWlu' +
			'ZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA2GlwcnAAAAC5aXBj' +
			'bwAAAHpodmNDAQNwAAAAkAAAAAAAePAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMA' +
			'eLoCQGEAAQAtQgEBA3AAAAMAkAAAAwAAAwB4oAMggBLFlupJKa5uAhoMCAAAAwDIAAADAAhAYgAB' +
			'AAdEAcFysGJAAAAAE2NvbHJuY2x4AAEADQAGgAAAABRpc3BlAAAAAAAABkAAAASwAAAAEHBpeGkA' +
			'AAAAAwgICAAAABdpcG1hAAAAAAAAAAEAAQSBAgMEAAAC8G1kYXQAAALkKAGvDEJiCwdGxsaGoYaG' +
			'RhcGBYWFRUVMoPrIJGv/+dg+DNFvbVxbvTxNMPlIJgLcugAAAwAAAwAAAwAAAwAAAwAAAwAEJKiH' +
			'ykEkF2ZAAAADAAADAAADAAADAAADAAADAAAdMJMJokAAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAcGH' +
			'AAADAAADAAADAAADAAADAAADAAADAAADABNwAAADAAADAAADAAADAAADAAADAAADAAADAApYAAAD' +
			'AAADAAADAAADAAADAAADAAADAAADAOCA5nCCo5tUEAB90rcX+wDI7faK94bBCK0YYdAi964KsL7k' +
			'MR6Cxg/kOeTDND1HsIrfUr/QmStYR5sFa9Q51CcoiPfEDbILEHY+xZT5wNZK42hZQaoVZU7UbEYf' +
			'IrEbfxbEfCu4UlDxgUbPQ7EfjxgUjiGzEngs7Eriu4Uuh+oUylzIU1qFXQKAAAADAAADAAADAAAD' +
			'AAADAAADAAADAAADABUQAAADAAADAAADAAADAAADAAADAAADAAADAecAAAMAAAMAAAMAAAMAAAMA' +
			'AAMAAAMAAAk4AmaSPfxhdOf4/7+L19JIa75ZUMsV1WGSHkzkpUyf2L9M7rgEeRrz259XhxsMQTp+' +
			'EzIFI7DSnYyD7hugqHOH/wgqC+EXf1y/Ff1mIydoVM2QAAADAAADAAADAAQkAK57AAADAAADAAAD' +
			'AvQAAAMAAAMAAAMD7gE2EAAAAwAAAwAAjoAAAAMAAAMAALiAAdrwAAADAAADAAHsAAADAAADAAAD' +
			'ArICeqAAAAMAAAMAA+AAAAMAAAMAAAVUAudgAAADAAADAAXQAAADAAADAAAHzAMSgAAAAwAAAwAI' +
			'OAAAAwAAAwAACsgEXpKJI/m6PE9DvZFrVhfMvp3v3TxJUasPIAAAAwAAAwAAZquwZQhGxKgAAAMA' +
			'AAMAAQEAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMAAAMABuQ=',
		'base64'
	);
	await writeFile(join(out, 'photo.heic'), heic);
}

/* ---------- Short PCM WAV tone ---------- */
{
	const rate = 44_100;
	const length = rate / 4;
	const wav = Buffer.alloc(44 + length * 2);
	wav.write('RIFF', 0);
	wav.writeUInt32LE(wav.length - 8, 4);
	wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(1, 22);
	wav.writeUInt32LE(rate, 24);
	wav.writeUInt32LE(rate * 2, 28);
	wav.writeUInt16LE(2, 32);
	wav.writeUInt16LE(16, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(length * 2, 40);
	for (let i = 0; i < length; i++)
		wav.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 8000), 44 + i * 2);
	await writeFile(join(out, 'tone.wav'), wav);
}

/* ---------- Stereo WAV with a silent left channel ---------- */
{
	const rate = 44_100;
	const length = rate / 2;
	const data = Buffer.alloc(44 + length * 4);
	data.write('RIFF', 0);
	data.writeUInt32LE(data.length - 8, 4);
	data.write('WAVEfmt ', 8);
	data.writeUInt32LE(16, 16);
	data.writeUInt16LE(1, 20);
	data.writeUInt16LE(2, 22);
	data.writeUInt32LE(rate, 24);
	data.writeUInt32LE(rate * 4, 28);
	data.writeUInt16LE(4, 32);
	data.writeUInt16LE(16, 34);
	data.write('data', 36);
	data.writeUInt32LE(length * 4, 40);
	for (let i = 0; i < length; i++) {
		data.writeInt16LE(0, 44 + i * 4);
		data.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 8000), 46 + i * 4);
	}
	await writeFile(join(out, 'tone-right-only.wav'), data);
}

/* ---------- 5.1 WAV whose only energy is in the centre channel ---------- */
{
	// A 5.1 WAV rather than a 5.1 MP4: this Chrome build decodes 6-channel AAC to
	// silence, so an MP4 fixture would prove nothing about the fold-down.
	const rate = 48_000;
	const channels = 6;
	const length = rate / 2;
	const data = Buffer.alloc(44 + length * channels * 2);
	data.write('RIFF', 0);
	data.writeUInt32LE(data.length - 8, 4);
	data.write('WAVEfmt ', 8);
	data.writeUInt32LE(16, 16);
	data.writeUInt16LE(1, 20);
	data.writeUInt16LE(channels, 22);
	data.writeUInt32LE(rate, 24);
	data.writeUInt32LE(rate * channels * 2, 28);
	data.writeUInt16LE(channels * 2, 32);
	data.writeUInt16LE(16, 34);
	data.write('data', 36);
	data.writeUInt32LE(length * channels * 2, 40);
	for (let i = 0; i < length; i++) {
		const value = Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 8000);
		for (let channel = 0; channel < channels; channel++) {
			data.writeInt16LE(channel === 2 ? value : 0, 44 + (i * channels + channel) * 2);
		}
	}
	await writeFile(join(out, 'tone-51.wav'), data);
}

/* ---------- 96 kHz WAV tone ---------- */
{
	// Above lamejs's 48 kHz ceiling, so the encoder is told 48 kHz and the PCM has
	// to be resampled to match or the track plays at half speed.
	const rate = 96_000;
	const seconds = 2;
	const length = rate * seconds;
	const data = Buffer.alloc(44 + length * 2);
	data.write('RIFF', 0);
	data.writeUInt32LE(data.length - 8, 4);
	data.write('WAVEfmt ', 8);
	data.writeUInt32LE(16, 16);
	data.writeUInt16LE(1, 20);
	data.writeUInt16LE(1, 22);
	data.writeUInt32LE(rate, 24);
	data.writeUInt32LE(rate * 2, 28);
	data.writeUInt16LE(2, 32);
	data.writeUInt16LE(16, 34);
	data.write('data', 36);
	data.writeUInt32LE(length * 2, 40);
	for (let i = 0; i < length; i++) {
		data.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 8000), 44 + i * 2);
	}
	await writeFile(join(out, 'tone-96k.wav'), data);
}

/* ---------- Developer data fixtures (JSON, YAML, TOML, large JSON) ---------- */
{
	await writeFile(
		join(out, 'sample.json'),
		JSON.stringify(
			{
				service: 'converty',
				version: 5,
				privacy: { uploads: false, offline: true },
				formats: ['json', 'yaml', 'csv', 'toml']
			},
			null,
			2
		)
	);
	await writeFile(
		join(out, 'sample.yaml'),
		`service: converty\nversion: 5\nprivacy:\n  uploads: false\n  offline: true\nformats:\n  - json\n  - yaml\n  - csv\n  - toml\n`
	);
	await writeFile(
		join(out, 'sample.toml'),
		`[service]\nname = "converty"\nversion = 5\n\n[privacy]\nuploads = false\noffline = true\n`
	);
	// ~500 KB JSON payload to exercise the dev-data worker threshold (>= 100 KB).
	const items = Array.from({ length: 4500 }, (_, i) => ({
		id: i + 1,
		name: `record-${i + 1}`,
		active: i % 2 === 0,
		score: (i * 13) % 100,
		tags: ['alpha', 'beta', 'gamma']
	}));
	await writeFile(join(out, 'large.json'), JSON.stringify({ items }));
}

console.log('fixtures written to', out);
