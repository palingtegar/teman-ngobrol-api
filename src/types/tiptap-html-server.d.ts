// `@tiptap/html/server` (render HTML di Node tanpa DOM) hanya punya tipe lewat
// `exports`, yang tidak terbaca moduleResolution node (commonjs). Tipenya sama
// dengan entri utama `@tiptap/html`.
declare module "@tiptap/html/server" {
  export { generateHTML } from "@tiptap/html";
}
