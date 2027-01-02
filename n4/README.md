# Mini-projet SOA — CH Sainte-Victoire (`ServiceGestionLits`)

Livrables des séances **S13** (cartographie SOA), **S14** (consommation puis exposition d’un service SOAP *contract-first*) et **S15** (architecture logique, fiches de service et conditions de succès) pour le **Cas 6 — Centre hospitalier « CH Sainte-Victoire »**.

## Contenu du dossier `n4/`

- [cartographie.md](cartographie.md) : hypothèses, capacités métier, services candidats, services écartés et choix du service SOAP (TP S13).
- [service.wsdl](service.wsdl) : contrat WSDL 1.1 (`document/literal`) de **`ServiceGestionLits`** (`targetNamespace="urn:ch-sainte-victoire:gestion-lits"`).
- [server.js](server.js) et [package.json](package.json) : implémentation Node.js (`node-soap`) des 3 opérations (`ConsulterLitsDisponibles`, `ReserverLit`, `LibererLit`) avec validation serveur et fautes SOAP 1.1 en HTTP `500`.
- [exemples/](exemples/) : requêtes/réponses enregistrées (service public + `ServiceGestionLits`) et [commandes-curl.txt](exemples/commandes-curl.txt).
- [architecture-logique.md](architecture-logique.md) : diagramme Mermaid logique, 2 flux principaux, analyse de dépendances et trajectoire d’encapsulation/remplacement (TP S15).
- [fiches/](fiches/) : 3 fiches de service complètes et chiffrées — [gestion-lits.md](fiches/gestion-lits.md), [identite-patient.md](fiches/identite-patient.md) et [admission.md](fiches/admission.md) (TP S15).
- [conditions-succes.md](conditions-succes.md) : 3 risques majeurs propres au cas et exigences en entrée (TP S15).

---

## 1. Analyse du service SOAP public (`NumberConversion`)

Appels effectués sur `https://www.dataaccess.com/webservicesserver/NumberConversion.wso` ([public-requete.xml](exemples/public-requete.xml) → [public-reponse.xml](exemples/public-reponse.xml) et [public-requete-erreur.xml](exemples/public-requete-erreur.xml) → [public-reponse-erreur.xml](exemples/public-reponse-erreur.xml)) :

1. Avec une valeur valide (`42`), le service répond **HTTP 200** avec `forty two ` dans `<m:NumberToWordsResult>`.
2. Avec une valeur qui viole le type `xs:unsignedLong` du WSDL (`abc`), le service ne renvoie **aucune faute SOAP** ni HTTP `500` : il répond **HTTP 200** avec une valeur numérique aberrante (`four million three hundred and forty thousand four hundred and sixty eight `).
3. **Le contrat XSD n’est donc pas réellement appliqué côté serveur** : le WSDL décrit l’interface sans que le serveur ne valide les messages entrants contre le schéma, ce qui impose d’implémenter une validation stricte dans notre propre service.

---

## 2. Démarrer le service SOAP `ServiceGestionLits`

Installation initiale des dépendances (une seule fois) :

```bash
npm --prefix n4 install
```

Démarrage en une commande (depuis la racine du dépôt) :

```bash
npm --prefix n4 start
```

- **Endpoint SOAP :** `http://localhost:8000/ws/gestion-lits`
- **WSDL exposé :** `http://localhost:8000/ws/gestion-lits?wsdl`

---

## 3. Vérification et commandes `curl`

### Récupérer le WSDL

```bash
curl -s http://localhost:8000/ws/gestion-lits?wsdl
```

### Appel nominal — `ConsulterLitsDisponibles` (`HTTP 200`)

```bash
curl -i -s -X POST http://localhost:8000/ws/gestion-lits \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:ch-sainte-victoire:gestion-lits/ConsulterLitsDisponibles"' \
  --data @n4/exemples/requete-consulter.xml
```

Enregistré dans [requete-consulter.xml](exemples/requete-consulter.xml) → [reponse-consulter.xml](exemples/reponse-consulter.xml).

### Appel nominal — `ReserverLit` (`HTTP 200`)

```bash
curl -i -s -X POST http://localhost:8000/ws/gestion-lits \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:ch-sainte-victoire:gestion-lits/ReserverLit"' \
  --data @n4/exemples/requete-nominale.xml
```

Enregistré dans [requete-nominale.xml](exemples/requete-nominale.xml) → [reponse-nominale.xml](exemples/reponse-nominale.xml).

### Appel invalide — Faute SOAP `soap:Client` (`HTTP 500`)

```bash
curl -i -s -X POST http://localhost:8000/ws/gestion-lits \
  -H 'Content-Type: text/xml; charset=utf-8' \
  -H 'SOAPAction: "urn:ch-sainte-victoire:gestion-lits/ReserverLit"' \
  --data @n4/exemples/requete-faute.xml
```

Enregistré dans [requete-faute.xml](exemples/requete-faute.xml) → [reponse-faute.xml](exemples/reponse-faute.xml) : renvoie bien `HTTP/1.1 500 Internal Server Error` avec `<faultcode>soap:Client</faultcode>` et `<detail><PatientInconnuFault>...`.
