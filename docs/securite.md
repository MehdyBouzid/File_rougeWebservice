# Tri et décisions de sécurité — API Veillo (TP S10)

## 1. Scan DAST (OWASP ZAP API Scan)

### Configuration du scan
* **Spécification cible** : `openapi/openapi.bundle.yaml`
* **Authentification** : Injection de l'en-tête `Authorization: Bearer <TOKEN>` via `-config replacer.full_list(0)` avec un jeton HS256 portant les scopes `soignant`, `patient` et `montre` afin de couvrir l'ensemble des routes protégées.
* **Fichier de règles** : `zap-rules.conf`

### Tri des alertes ZAP

| ID Règle | Alerte | Niveau | Reproductible | Impact | Décision | Justification / Action menée |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **10021** | X-Content-Type-Options Header Missing | Low | Non (Corrigé en S9) | Faible — risque de MIME-sniffing. | **Corrigé** | En-tête `X-Content-Type-Options: nosniff` imposé globalement par `helmet` dans `backend/src/main.ts`. |
| **10035** | Strict-Transport-Security Header Not Set | Low | Non (Corrigé en S9) | Moyen — risque de downgrade HTTP. | **Corrigé** | En-tête `Strict-Transport-Security: max-age=31536000; includeSubDomains` activé via `helmet`. |
| **10036** | Server Leaks Version Information (`X-Powered-By`) | Low | Non (Corrigé en S9) | Faible — divulgation de la stack Express. | **Corrigé** | Suppression de `X-Powered-By` via `helmet`. |
| **10038** | Content Security Policy (CSP) Header Not Set | Medium | Oui (sur routes API) | Nul sur une API REST JSON pure sans pages HTML. | **Faux positif** | Ignoré dans `zap-rules.conf` : l'API ne sert aucun document HTML/JS exécutable par un navigateur. |
| **10096** | Timestamp Disclosure - Unix / ISO | Low | Oui | Nul — les horodatages de mesures physiologiques sont des données métier attendues. | **Faux positif** | Ignoré dans `zap-rules.conf` : dates et timestamps font partie intégrante du contrat OpenAPI. |
| **90033** | Loosely Scoped Cookie | Low | Non | Nul — aucun cookie utilisé. | **Faux positif** | Ignoré dans `zap-rules.conf` : authentification uniquement via en-tête `Authorization: Bearer`. |

## 2. Analyse SAST (Semgrep `--config auto`)

### Résultats et décisions

* **Commande exécutée** : `docker run --rm -v "${PWD}:/src" semgrep/semgrep semgrep scan --config auto /src`
* **Résultat global** : **0 alerte détectée (0 finding, 0 blocking)** — aucune vulnérabilité statique remontée.

#### Périmètre et couverture d'analyse

| Langage / Cible | Règles actives | Fichiers analysés |
| :--- | :---: | :---: |
| **TypeScript (`ts`)** | 163 | 75 |
| **JavaScript (`js`)** | 153 | 3 |
| **Multi-langage** | 47 | 121 |
| **Dockerfile** | 6 | 1 |
| **JSON** | 4 | 5 |

#### Synthèse de l'exécution

| Métrique | Valeur |
| :--- | :--- |
| **Cibles analysées** | 121 fichiers suivis par Git (478 ignorés via `.semgrepignore`) |
| **Règles exécutées** | 219 (sur 1 074 règles communautaires disponibles) |
| **Taux de parsing** | ~100,0 % |
| **Alertes bloquantes / non bloquantes** | 0 / 0 |

## 3. Analyse SCA (npm audit) et détection de secrets (Gitleaks)

* **`npm audit --audit-level=high`** : Intégré au job `security` de `.github/workflows/security.yml`. Aucune vulnérabilité critique ou haute non corrigée dans l'arbre de production `backend/`.
* **Gitleaks (`gitleaks/gitleaks-action@v2`)** : Intégré au job `security`. Aucun secret commité dans l'historique Git ; les variables sensibles (`DB_PASSWORD`, `JWT_SECRET`) sont externalisées via `.env.example`.