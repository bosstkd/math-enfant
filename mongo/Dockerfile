# Image MongoDB du projet : image officielle + démarrage avec authentification activée par défaut.
# Construite depuis la racine du dépôt (contexte « . », comme les images client/ et server/).
# La version majeure de production est celle de la ligne FROM ci-dessous (source unique, voir
# server/test/versionMongo.js) : docker-compose*.yml, la CI et les tests d'intégration s'y alignent.
FROM mongo:8
COPY mongo/demarrer-mongo.sh /usr/local/bin/demarrer-mongo.sh
RUN chmod 0755 /usr/local/bin/demarrer-mongo.sh && mkdir -p /secrets
ENTRYPOINT ["demarrer-mongo.sh"]
CMD ["mongod"]
