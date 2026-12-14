# Image MongoDB du projet : image officielle + démarrage avec authentification activée par défaut.
# Construite depuis la racine du dépôt (contexte « . », comme les images client/ et server/).
# Version unique de MongoDB dans tout le dépôt : celle de la ligne FROM ci-dessous, 4.4.29 (démarre sans AVX ;
# source unique, voir server/test/versionMongo.js) : docker-compose*.yml, la CI et les tests d'intégration s'y alignent
# (server/test/referencesMongo.test.js refuse toute autre version). MongoDB 4.4 est en fin de vie : docs/05-dette-technique.md.
FROM mongo:4.4.29
COPY mongo/demarrer-mongo.sh /usr/local/bin/demarrer-mongo.sh
RUN chmod 0755 /usr/local/bin/demarrer-mongo.sh && mkdir -p /secrets
ENTRYPOINT ["demarrer-mongo.sh"]
CMD ["mongod"]
