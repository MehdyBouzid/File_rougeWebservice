'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const soap = require('soap');

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '127.0.0.1';
const SOAP_PATH = '/ws/gestion-lits';
const WSDL_PATH = path.join(__dirname, 'service.wsdl');

const SITES_AUTORISES = new Set(['SITE_NORD', 'SITE_SUD']);
const TYPES_LITS_AUTORISES = new Set([
  'STANDARD',
  'SOINS_INTENSIFS',
  'PEDIATRIE',
  'ISOLEMENT',
]);
const MOTIFS_LIBERATION_AUTORISES = new Set([
  'ANNULATION_RESERVATION',
  'SORTIE_PATIENT',
  'TRANSFERT',
]);
const SERVICES_CONNUS = new Set([
  'MED_INTERNE',
  'CHIRURGIE',
  'MATERNITE',
  'REANIMATION',
  'URGENCES',
  'PEDIATRIE',
  'GERIATRIE',
  'SSR',
  'CELLULE_LITS',
]);

const REGEX_ID_LIT = /^LIT-(NORD|SUD)-[A-Z0-9]{2,12}-[0-9]{3}$/;
const REGEX_IPP = /^IPP-[0-9]{8}$/;
const REGEX_SERVICE_CODE = /^[A-Z][A-Z0-9_]{1,29}$/;
const REGEX_OPERATEUR = /^(RPPS|MAT)-[0-9]{5,11}$/;

// Jeu de données en mémoire représentatif des 2 sites du CH Sainte-Victoire
const lits = [
  {
    idLit: 'LIT-NORD-MED-101',
    site: 'SITE_NORD',
    serviceCode: 'MED_INTERNE',
    chambre: 'N-101',
    typeLit: 'STANDARD',
    statut: 'LIBRE',
    disponibleDepuis: '2026-12-13T07:30:00.000Z',
  },
  {
    idLit: 'LIT-NORD-CHIR-204',
    site: 'SITE_NORD',
    serviceCode: 'CHIRURGIE',
    chambre: 'N-204',
    typeLit: 'STANDARD',
    statut: 'LIBRE',
    disponibleDepuis: '2026-12-13T08:15:00.000Z',
  },
  {
    idLit: 'LIT-NORD-REA-002',
    site: 'SITE_NORD',
    serviceCode: 'REANIMATION',
    chambre: 'N-REA02',
    typeLit: 'SOINS_INTENSIFS',
    statut: 'LIBRE',
    disponibleDepuis: '2026-12-13T06:00:00.000Z',
  },
  {
    idLit: 'LIT-NORD-MAT-305',
    site: 'SITE_NORD',
    serviceCode: 'MATERNITE',
    chambre: 'N-305',
    typeLit: 'STANDARD',
    statut: 'OCCUPE',
    disponibleDepuis: '2026-12-12T19:00:00.000Z',
  },
  {
    idLit: 'LIT-NORD-ISO-112',
    site: 'SITE_NORD',
    serviceCode: 'MED_INTERNE',
    chambre: 'N-112',
    typeLit: 'ISOLEMENT',
    statut: 'BIONETTOYAGE',
    disponibleDepuis: '2026-12-13T11:45:00.000Z',
  },
  {
    idLit: 'LIT-SUD-GER-401',
    site: 'SITE_SUD',
    serviceCode: 'GERIATRIE',
    chambre: 'S-401',
    typeLit: 'STANDARD',
    statut: 'LIBRE',
    disponibleDepuis: '2026-12-13T09:00:00.000Z',
  },
  {
    idLit: 'LIT-SUD-SSR-410',
    site: 'SITE_SUD',
    serviceCode: 'SSR',
    chambre: 'S-410',
    typeLit: 'STANDARD',
    statut: 'RESERVE',
    disponibleDepuis: '2026-12-13T10:20:00.000Z',
  },
];

let reservationCounter = 1;

function createClientFault(faultName, code, message, champ, valeurRecue) {
  const detailBody = { code, message };
  if (champ !== undefined) {
    detailBody.champ = champ;
  }
  if (valeurRecue !== undefined && valeurRecue !== null) {
    detailBody.valeurRecue = String(valeurRecue);
  }

  return {
    Fault: {
      faultcode: 'soap:Client',
      faultstring: message,
      detail: {
        [faultName]: detailBody,
      },
      statusCode: 500,
    },
  };
}

function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function parseBooleanStrict(value) {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return null;
}

const serviceImplementation = {
  ServiceGestionLits: {
    GestionLitsPort: {
      ConsulterLitsDisponibles(args) {
        const input = args || {};
        const site = input.site !== undefined ? asTrimmedString(input.site) : undefined;
        const serviceCode =
          input.serviceCode !== undefined ? asTrimmedString(input.serviceCode) : undefined;
        const typeLit =
          input.typeLit !== undefined ? asTrimmedString(input.typeLit) : undefined;

        if (site !== undefined && site !== '' && !SITES_AUTORISES.has(site)) {
          throw createClientFault(
            'ServiceHospitalierInconnuFault',
            'SITE_INCONNU',
            `Le site hospitalier "${site}" est inconnu (valeurs autorisées : SITE_NORD, SITE_SUD).`,
            'site',
            site,
          );
        }

        if (serviceCode !== undefined && serviceCode !== '') {
          if (!REGEX_SERVICE_CODE.test(serviceCode)) {
            throw createClientFault(
              'CritereRechercheInvalideFault',
              'FORMAT_SERVICE_INVALIDE',
              `Le code service "${serviceCode}" ne respecte pas le motif [A-Z][A-Z0-9_]{1,29}.`,
              'serviceCode',
              serviceCode,
            );
          }
          if (!SERVICES_CONNUS.has(serviceCode)) {
            throw createClientFault(
              'ServiceHospitalierInconnuFault',
              'SERVICE_INCONNU',
              `Le service hospitalier "${serviceCode}" n'existe pas au CH Sainte-Victoire.`,
              'serviceCode',
              serviceCode,
            );
          }
        }

        if (typeLit !== undefined && typeLit !== '' && !TYPES_LITS_AUTORISES.has(typeLit)) {
          throw createClientFault(
            'CritereRechercheInvalideFault',
            'TYPE_LIT_INVALIDE',
            `Le type de lit "${typeLit}" est invalide (STANDARD, SOINS_INTENSIFS, PEDIATRIE, ISOLEMENT).`,
            'typeLit',
            typeLit,
          );
        }

        const disponibles = lits.filter((lit) => {
          if (lit.statut !== 'LIBRE') return false;
          if (site && lit.site !== site) return false;
          if (serviceCode && lit.serviceCode !== serviceCode) return false;
          if (typeLit && lit.typeLit !== typeLit) return false;
          return true;
        });

        return {
          horodatageConsultation: new Date().toISOString(),
          nombreTotalDisponibles: disponibles.length,
          lits: disponibles,
        };
      },

      ReserverLit(args) {
        const input = args || {};
        const idLit = asTrimmedString(input.idLit);
        const ippPatient = asTrimmedString(input.ippPatient);
        const serviceDemandeur = asTrimmedString(input.serviceDemandeur);
        const identifiantDemandeur = asTrimmedString(input.identifiantDemandeur);
        const motif = asTrimmedString(input.motif);
        const dureeBrute = input.dureeValiditeMinutes;
        const dureeValiditeMinutes = Number(dureeBrute);

        if (!REGEX_ID_LIT.test(idLit)) {
          throw createClientFault(
            'LitInexistantFault',
            'ID_LIT_INVALIDE',
            `L'identifiant de lit "${idLit}" est invalide (format attendu : LIT-NORD-MED-101).`,
            'idLit',
            idLit,
          );
        }

        if (!REGEX_IPP.test(ippPatient)) {
          throw createClientFault(
            'PatientInconnuFault',
            'IPP_INVALIDE',
            `L'identifiant patient "${ippPatient}" ne respecte pas le format IPP-[0-9]{8}.`,
            'ippPatient',
            ippPatient,
          );
        }

        if (!REGEX_SERVICE_CODE.test(serviceDemandeur) || !SERVICES_CONNUS.has(serviceDemandeur)) {
          throw createClientFault(
            'ServiceHospitalierInconnuFault',
            'SERVICE_DEMANDEUR_INCONNU',
            `Le service demandeur "${serviceDemandeur}" est inconnu.`,
            'serviceDemandeur',
            serviceDemandeur,
          );
        }

        if (!REGEX_OPERATEUR.test(identifiantDemandeur)) {
          throw createClientFault(
            'CritereRechercheInvalideFault',
            'OPERATEUR_INVALIDE',
            `L'identifiant demandeur "${identifiantDemandeur}" doit respecter le format (RPPS|MAT)-[0-9]{5,11}.`,
            'identifiantDemandeur',
            identifiantDemandeur,
          );
        }

        if (motif.length < 3 || motif.length > 250) {
          throw createClientFault(
            'CritereRechercheInvalideFault',
            'MOTIF_INVALIDE',
            'Le motif doit contenir entre 3 et 250 caractères.',
            'motif',
            motif,
          );
        }

        if (
          !Number.isInteger(dureeValiditeMinutes) ||
          dureeValiditeMinutes < 15 ||
          dureeValiditeMinutes > 180
        ) {
          throw createClientFault(
            'DureeReservationInvalideFault',
            'DUREE_HORS_BORNES',
            `La durée de validité (${dureeBrute}) doit être un entier compris entre 15 et 180 minutes.`,
            'dureeValiditeMinutes',
            dureeBrute,
          );
        }

        const lit = lits.find((item) => item.idLit === idLit);
        if (!lit) {
          throw createClientFault(
            'LitInexistantFault',
            'LIT_INTROUVABLE',
            `Aucun lit trouvé pour l'identifiant "${idLit}".`,
            'idLit',
            idLit,
          );
        }

        if (lit.statut !== 'LIBRE') {
          throw createClientFault(
            'LitIndisponibleFault',
            'LIT_NON_LIBRE',
            `Le lit "${idLit}" n'est pas disponible (statut actuel : ${lit.statut}).`,
            'idLit',
            idLit,
          );
        }

        const now = new Date();
        const expireLe = new Date(now.getTime() + dureeValiditeMinutes * 60_000);
        const dateTag = now.toISOString().slice(0, 10).replace(/-/g, '');
        const idReservation = `RES-${dateTag}-${String(reservationCounter++).padStart(4, '0')}`;

        lit.statut = 'RESERVE';

        return {
          idReservation,
          idLit: lit.idLit,
          ippPatient,
          statutLit: lit.statut,
          dateReservation: now.toISOString(),
          expireLe: expireLe.toISOString(),
        };
      },

      LibererLit(args) {
        const input = args || {};
        const idLit = asTrimmedString(input.idLit);
        const motifLiberation = asTrimmedString(input.motifLiberation);
        const identifiantOperateur = asTrimmedString(input.identifiantOperateur);
        const bionettoyageRequis = parseBooleanStrict(input.bionettoyageRequis);

        if (!REGEX_ID_LIT.test(idLit)) {
          throw createClientFault(
            'LitInexistantFault',
            'ID_LIT_INVALIDE',
            `L'identifiant de lit "${idLit}" est invalide.`,
            'idLit',
            idLit,
          );
        }

        if (!MOTIFS_LIBERATION_AUTORISES.has(motifLiberation)) {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'MOTIF_LIBERATION_INVALIDE',
            `Le motif de libération "${motifLiberation}" est invalide.`,
            'motifLiberation',
            motifLiberation,
          );
        }

        if (!REGEX_OPERATEUR.test(identifiantOperateur)) {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'OPERATEUR_INVALIDE',
            `L'identifiant opérateur "${identifiantOperateur}" doit respecter le format (RPPS|MAT)-[0-9]{5,11}.`,
            'identifiantOperateur',
            identifiantOperateur,
          );
        }

        if (bionettoyageRequis === null) {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'BOOLEEN_INVALIDE',
            'Le champ bionettoyageRequis doit être un booléen (true ou false).',
            'bionettoyageRequis',
            input.bionettoyageRequis,
          );
        }

        const lit = lits.find((item) => item.idLit === idLit);
        if (!lit) {
          throw createClientFault(
            'LitInexistantFault',
            'LIT_INTROUVABLE',
            `Aucun lit trouvé pour l'identifiant "${idLit}".`,
            'idLit',
            idLit,
          );
        }

        if (lit.statut === 'LIBRE') {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'LIT_DEJA_LIBRE',
            `Le lit "${idLit}" est déjà LIBRE.`,
            'idLit',
            idLit,
          );
        }

        if (motifLiberation === 'ANNULATION_RESERVATION' && lit.statut !== 'RESERVE') {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'TRANSITION_INCOHERENTE',
            `Impossible d'annuler une réservation sur le lit "${idLit}" (statut actuel : ${lit.statut}).`,
            'motifLiberation',
            motifLiberation,
          );
        }

        if (
          (motifLiberation === 'SORTIE_PATIENT' || motifLiberation === 'TRANSFERT') &&
          lit.statut !== 'OCCUPE'
        ) {
          throw createClientFault(
            'TransitionStatutInvalideFault',
            'TRANSITION_INCOHERENTE',
            `Le motif "${motifLiberation}" requiert un lit OCCUPE (statut actuel : ${lit.statut}).`,
            'motifLiberation',
            motifLiberation,
          );
        }

        const now = new Date().toISOString();
        lit.statut = bionettoyageRequis ? 'BIONETTOYAGE' : 'LIBRE';
        if (lit.statut === 'LIBRE') {
          lit.disponibleDepuis = now;
        }

        return {
          idLit: lit.idLit,
          nouveauStatut: lit.statut,
          horodatageLiberation: now,
        };
      },
    },
  },
};

const wsdlXml = fs.readFileSync(WSDL_PATH, 'utf8');

const server = http.createServer((req, res) => {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(`Endpoint SOAP disponible sur ${SOAP_PATH} (WSDL : ${SOAP_PATH}?wsdl)\n`);
});

server.listen(PORT, HOST, () => {
  soap.listen(server, SOAP_PATH, serviceImplementation, wsdlXml, () => {
    console.log(`ServiceGestionLits SOAP prêt sur http://localhost:${PORT}${SOAP_PATH}`);
    console.log(`WSDL exposé sur http://localhost:${PORT}${SOAP_PATH}?wsdl`);
  });
});
