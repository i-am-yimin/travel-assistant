FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && apt-get clean
WORKDIR /srv/journey
COPY volume_guard.py gate.html gate.js provision.py package.json shell.js app.js account.js api.js art.js journey.js ledger.js map.js model.js providers.js server.js tracking.js index.html map.html style.css store.py schema.sql migration-002.sql backup.py ./
RUN mkdir -p private/production && chown node:node private/production && chmod 0700 private/production
USER node
ENV PYTHON=python3 NODE_ENV=production PORT=4173 CONTAINER_NETWORK=internal
CMD ["python3","-I","volume_guard.py"]
