import { convertAnnotatePdf } from '#lib/pipelines/annotate-pdf';
import { convertSplitPdf } from '#lib/pipelines/split-pdf';
import { convertInspectPdf } from '#lib/pipelines/merge-pdf';
import { serve } from '../serve';

serve({
	'merge-pdf': convertInspectPdf,
	'split-pdf': convertSplitPdf,
	'watermark-pdf': convertAnnotatePdf,
	'page-numbers-pdf': convertAnnotatePdf,
	'header-footer-pdf': convertAnnotatePdf
});
