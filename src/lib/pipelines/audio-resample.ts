import type { StereoMix } from './audio-downmix';

/**
 * Linear resampling for the cases where `clampSampleRate` moves the rate the
 * encoder is told about. The MP3 frame header carries that rate, so PCM handed
 * over at any other rate plays at the wrong speed.
 *
 * Streaming on purpose: a 30-minute video track is ~700 MB as f32 stereo, so
 * nothing here may hold the whole track. Linear interpolation is enough because
 * the encoder band-limits its input anyway, and only rates outside 8–48 kHz ever
 * reach this path.
 */
export interface StereoResampler {
	push(mix: StereoMix): StereoMix;
	flush(): StereoMix;
}

const EMPTY: StereoMix = { left: new Float32Array(0), right: null };

function sampleAt(data: Float32Array, position: number): number {
	const index = Math.floor(position);
	const current = data[index] ?? 0;
	const next = data[Math.min(index + 1, data.length - 1)] ?? current;
	return current + (next - current) * (position - index);
}

export function createResampler(from: number, to: number): StereoResampler {
	if (!(from > 0) || !(to > 0) || from === to) {
		return { push: (mix) => mix, flush: () => EMPTY };
	}

	const step = from / to;
	let pendingLeft = new Float32Array(0);
	let pendingRight: Float32Array | null = null;
	let position = 0;

	/** Reads positions until the buffer no longer proves a right-hand neighbour. */
	function drain(final: boolean): StereoMix {
		const limit = final ? pendingLeft.length - 1 : pendingLeft.length - 2;
		const left: number[] = [];
		const right: number[] = [];
		while (position <= limit) {
			left.push(sampleAt(pendingLeft, position));
			if (pendingRight) right.push(sampleAt(pendingRight, position));
			position += step;
		}
		const consumed = Math.min(Math.floor(position), pendingLeft.length);
		if (consumed > 0) {
			pendingLeft = pendingLeft.slice(consumed);
			if (pendingRight) pendingRight = pendingRight.slice(consumed);
			position -= consumed;
		}
		return {
			left: Float32Array.from(left),
			right: pendingRight ? Float32Array.from(right) : null
		};
	}

	return {
		push(mix) {
			const left = new Float32Array(pendingLeft.length + mix.left.length);
			left.set(pendingLeft);
			left.set(mix.left, pendingLeft.length);
			pendingLeft = left;
			if (mix.right) {
				const right = new Float32Array((pendingRight?.length ?? 0) + mix.right.length);
				if (pendingRight) right.set(pendingRight);
				right.set(mix.right, pendingRight?.length ?? 0);
				pendingRight = right;
			}
			return drain(false);
		},
		flush() {
			const tail = drain(true);
			pendingLeft = new Float32Array(0);
			pendingRight = null;
			position = 0;
			return tail;
		}
	};
}

/** Convenience for a fully decoded buffer, where nothing needs to be streamed. */
export function resampleStereo(mix: StereoMix, from: number, to: number): StereoMix {
	if (from === to) return mix;
	const resampler = createResampler(from, to);
	const head = resampler.push(mix);
	const tail = resampler.flush();
	const left = new Float32Array(head.left.length + tail.left.length);
	left.set(head.left);
	left.set(tail.left, head.left.length);
	if (!head.right || !tail.right) return { left, right: null };
	const right = new Float32Array(head.right.length + tail.right.length);
	right.set(head.right);
	right.set(tail.right, head.right.length);
	return { left, right };
}
