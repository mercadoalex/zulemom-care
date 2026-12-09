# Prueba de uso del Amplify skill (AWS Agent Toolkit)

Requisito del hackathon: construir la app con el skill de Amplify del AWS Agent Toolkit.

## Instalación

El skill es `aws-amplify`, parte de https://github.com/aws/agent-toolkit-for-aws (`skills/core-skills/aws-amplify`).

Instalación oficial para Kiro:

```bash
npx skills add aws/agent-toolkit-for-aws/skills     # instala en ~/.kiro/skills/ (global) o .kiro/skills/ (proyecto)
```

Servidor MCP de AWS (opcional, en `.kiro/settings/mcp.json`):

```json
{ "mcpServers": { "aws": { "command": "uvx", "args": ["mcp-proxy-for-aws-cli@latest", "https://aws-mcp.us-east-1.api.aws/mcp", "--metadata", "AWS_REGION=us-east-1"] } } }
```

## Qué se hizo en este repo

- Se copió el skill a `.kiro/skills/aws-amplify/` desde el commit `c24053b6a2a9135b99b12d8226da3c1e1fb61c97` del repositorio del toolkit.
- El agente siguió sus guías de Gen 2: `gen2-scaffolding`, `gen2-data-schema`, `gen2-functions`, `gen2-functions-apis`, `gen2-auth-backend`, `gen2-storage`, `gen2-ai`, `gen2-hosting`.
- El skill indica `npm create vite` y luego `npm create amplify@latest -y`; es el orden usado.

## Comandos ejecutados

```bash
git clone --depth 1 https://github.com/aws/agent-toolkit-for-aws /tmp/atk
cp -R /tmp/atk/skills/core-skills/aws-amplify .kiro/skills/aws-amplify
npm create vite@latest zc-vite -- --template react-ts
npm create amplify@latest -y
npm i @aws-amplify/ui-react @aws-amplify/ui-react-ai react-router-dom ask-sdk-core ask-sdk-model
```

## Capturas pendientes (hazlas tú)

- [ ] `~/.kiro/skills/aws-amplify` o `.kiro/skills/aws-amplify` visible en Kiro (panel de skills).
- [ ] Una conversación de Kiro donde se active el skill `aws-amplify`.
- [ ] Salida de `npx ampx sandbox` y consola de Amplify con el backend desplegado.
- [ ] (Si lo usas) servidor MCP `aws` conectado.

Pega las capturas en `docs/proof/` y enlázalas aquí.
