// TypeScript does not know what a CSS Module import returns. The bundler's CSS
// plugin turns the class map into an object of hashed class names; this declaration
// lets `import styles from './panel.module.css'` typecheck.
declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}
