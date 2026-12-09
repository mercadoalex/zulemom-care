// Sintetiza el backend de Amplify (CDK) SIN credenciales de AWS ni despliegue.
// Detecta errores de construcción, reglas de autorización inválidas y fallos de empaquetado de las Lambdas.
// Uso: scripts/synth-check.sh
await import('../amplify/backend');
export {};
