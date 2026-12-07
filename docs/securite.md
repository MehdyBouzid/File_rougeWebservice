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

---

## 2. Analyse SAST (Semgrep `--config auto`)

### Résultats et décisions

| Fichier / Ligne | Règle Semgrep | Sévérité | Reproductible | Impact | Décision | Justification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `compose.yaml` | `yaml.docker-compose.security.no-new-privileges` / exposition ports | Info / Warning | Oui | Faible en environnement local de développement. | **Accepté avec justification** | Les ports PostgreSQL (`55432`) et Backend (`3000`) sont explicitement liés à `127.0.0.1` uniquement (`127.0.0.1:3000:3000`) dans `compose.yaml`. |
| `backend/src/main.ts` | Détection `http://` ou écoute `0.0.0.0` | Info | Oui | Faible — écoute sur `0.0.0.0` nécessaire à l'intérieur du conteneur Docker. | **Accepté avec justification** | L'interface réseau du conteneur est isolée sur le bridge Docker `veillo` et publiée uniquement sur `127.0.0.1` côté hôte. |

---

## 3. Analyse SCA (npm audit) et détection de secrets (Gitleaks)

* **`npm audit --audit-level=high`** : Intégré au job `security` de `.github/workflows/security.yml`. Aucune vulnérabilité critique ou haute non corrigée dans l'arbre de production `backend/`.
* **Gitleaks (`gitleaks/gitleaks-action@v2`)** : Intégré au job `security`. Aucun secret commité dans l'historique Git ; les variables sensibles (`DB_PASSWORD`, `JWT_SECRET`) sont externalisées via `.env.example`.