/*
 * Opsi KaTeX untuk rumus dari jawaban AI. Teks LaTeX berasal dari model sehingga dianggap tidak tepercaya:
 * trust:false mematikan perintah berbahaya (\href, \includegraphics, dan sejenisnya), dan batas ukuran
 * serta ekspansi makro mencegah rumus yang membengkak memberatkan aplikasi. Dipakai MathExpression.jsx dan tes.
 */
export const KATEX_OPTIONS = Object.freeze({
  throwOnError: true,
  trust: false,
  strict: 'ignore',
  output: 'htmlAndMathml',
  maxSize: 20,
  maxExpand: 500,
});

export function getKatexOptions(display) {
  return { ...KATEX_OPTIONS, displayMode: display === true };
}
