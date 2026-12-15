# Image MongoDB du projet : image officielle + démarrage avec authentification activée par défaut.
# Construite depuis la racine du dépôt (contexte « . », comme les images client/ et server/).
# Version unique de MongoDB dans tout le dépôt : celle de la ligne FROM ci-dessous, 4.4.29 (démarre sans AVX ;
# source unique, voir server/test/versionMongo.js) : docker-compose*.yml, la CI et les tests d'intégration s'y alignent
# (server/test/referencesMongo.test.js refuse toute autre version). Image figée par digest (story #219 :
# même contenu à chaque construction ; server/test/versionMongo.js DIGEST_MONGO). Pré-vérification du volume : sonder-volume.sh. MongoDB 4.4 est en fin de vie : docs/05-dette-technique.md.
FROM mongo:4.4.29@sha256:52c42cbab240b3c5b1748582cc13ef46d521ddacae002bbbda645cebed270ec0
COPY mongo/demarrer-mongo.sh /usr/local/bin/demarrer-mongo.sh
COPY mongo/sonder-volume.sh /usr/local/bin/sonder-volume.sh
RUN chmod 0755 /usr/local/bin/demarrer-mongo.sh /usr/local/bin/sonder-volume.sh && mkdir -p /secrets
ENTRYPOINT ["demarrer-mongo.sh"]
CMD ["mongod"]
