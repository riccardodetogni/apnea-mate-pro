// Apnea Mate — Terms of use and community guidelines.
// Italian is the binding version; English is a translation.
// Bump TERMS_VERSION on any material change: signed-in users are then asked to
// accept again (TermsGate), and the accepted version is stored in terms_acceptances.

import type { Language } from "@/lib/i18n";
import type { PrivacySection } from "@/lib/privacyPolicy";
import { PRIVACY_CONTROLLER } from "@/lib/privacyPolicy";

export const TERMS_VERSION = "2026-12-11";

export const TERMS_LAST_UPDATED = {
  it: "11 dicembre 2026",
  en: "11 December 2026",
} as const;

export const SUPPORT_EMAIL = "support@apneamate.com";

export interface TermsOfUse {
  pageTitle: string;
  intro: string;
  langDisclaimer?: string;
  lastUpdatedLabel: string;
  sections: PrivacySection[];
}

const it = (): TermsOfUse => ({
  pageTitle: "Termini d'uso e linee guida della community",
  intro:
    `Questi termini regolano l'uso dell'app e del sito Apnea Mate, gestiti da ${PRIVACY_CONTROLLER.company}, ${PRIVACY_CONTROLLER.address}, P.IVA ${PRIVACY_CONTROLLER.vat}. Creando un account o usando Apnea Mate li accetti.`,
  lastUpdatedLabel: "Ultimo aggiornamento",
  sections: [
    {
      number: "1",
      title: "Il tuo account",
      paragraphs: [
        "Fornisci informazioni vere e aggiornate e non creare account a nome di altre persone. Sei responsabile di ciò che accade con il tuo account e delle credenziali di accesso.",
        "Puoi eliminare il tuo account in qualsiasi momento dal profilo (Profilo > Elimina account).",
      ],
    },
    {
      number: "2",
      title: "Regole della community: tolleranza zero",
      paragraphs: [
        "Apnea Mate non tollera contenuti offensivi o comportamenti abusivi. È vietato pubblicare, inviare o condividere, nel profilo, nelle sessioni, negli spot, nei gruppi, negli eventi, nei corsi e nei messaggi:",
      ],
      list: [
        "molestie, bullismo, intimidazioni o minacce verso altre persone;",
        "contenuti che incitano all'odio o discriminano per origine, religione, genere, orientamento sessuale, disabilità o altre caratteristiche personali;",
        "contenuti sessualmente espliciti o rivolti a minori in modo inappropriato;",
        "violenza, contenuti cruenti o che incoraggiano l'autolesionismo;",
        "spam, truffe, pubblicità non richiesta o link ingannevoli;",
        "contenuti illegali, o che violano diritti d'autore, marchi o la privacy di altri (ad esempio dati personali o foto di terzi senza consenso);",
        "furti d'identità o profili falsi;",
        "incitamento a pratiche pericolose, come l'apnea in acqua senza un compagno o oltre i propri limiti.",
      ],
    },
    {
      number: "3",
      title: "Segnalazioni, blocco e provvedimenti",
      paragraphs: [
        "Puoi segnalare qualsiasi utente, messaggio, sessione, spot, gruppo, evento o corso dal relativo menu «Segnala», e bloccare un utente dal suo profilo o dalla chat. Un utente bloccato non può scriverti in privato e non vedi più i suoi messaggi né il suo profilo nelle ricerche.",
        "Esaminiamo ogni segnalazione entro 24 ore. I contenuti che violano queste regole vengono rimossi e gli account responsabili vengono sospesi o eliminati, anche senza preavviso. Nei casi gravi possiamo informare le autorità competenti.",
      ],
    },
    {
      number: "4",
      title: "I contenuti che pubblichi",
      paragraphs: [
        "I contenuti che pubblichi restano tuoi. Pubblicandoli ci concedi il diritto, non esclusivo e gratuito, di mostrarli agli altri utenti all'interno di Apnea Mate per il funzionamento del servizio. Sei responsabile di ciò che pubblichi e garantisci di averne il diritto.",
      ],
    },
    {
      number: "5",
      title: "Sicurezza in apnea",
      paragraphs: [
        "L'apnea è un'attività potenzialmente pericolosa. Apnea Mate mette in contatto apneisti, istruttori e scuole, ma non sostituisce la formazione di una didattica riconosciuta né la valutazione di un medico.",
        "Gli strumenti di allenamento dell'app sono pensati solo per l'allenamento a secco. Non praticare mai l'apnea in acqua da solo.",
        "Sessioni, uscite, eventi e corsi sono organizzati dagli utenti, dalle scuole e dagli istruttori, che ne sono responsabili. Apnea Mate non organizza le attività e non verifica le condizioni in cui si svolgono.",
      ],
    },
    {
      number: "6",
      title: "Responsabilità",
      paragraphs: [
        "Apnea Mate è fornita così com'è. Nei limiti consentiti dalla legge, non rispondiamo dei contenuti pubblicati dagli utenti né dei danni derivanti dalle attività organizzate tramite l'app.",
      ],
    },
    {
      number: "7",
      title: "Modifiche e legge applicabile",
      paragraphs: [
        "Possiamo aggiornare questi termini. In caso di modifiche importanti ti chiederemo di accettarli di nuovo nell'app.",
        "Questi termini sono regolati dalla legge italiana. Per il trattamento dei dati personali vale l'Informativa Privacy.",
      ],
    },
    {
      number: "8",
      title: "Contatti",
      paragraphs: [`Per domande o segnalazioni urgenti scrivi a ${SUPPORT_EMAIL}.`],
    },
  ],
});

const en = (): TermsOfUse => ({
  pageTitle: "Terms of use and community guidelines",
  intro:
    `These terms govern the use of the Apnea Mate app and website, run by ${PRIVACY_CONTROLLER.company}, ${PRIVACY_CONTROLLER.address}, VAT ${PRIVACY_CONTROLLER.vat}. By creating an account or using Apnea Mate you accept them.`,
  langDisclaimer: "This is a translation. The Italian version is the binding one.",
  lastUpdatedLabel: "Last updated",
  sections: [
    {
      number: "1",
      title: "Your account",
      paragraphs: [
        "Give true and up-to-date information and do not create accounts in other people's names. You are responsible for what happens with your account and its sign-in details.",
        "You can delete your account at any time from your profile (Profile > Delete account).",
      ],
    },
    {
      number: "2",
      title: "Community rules: zero tolerance",
      paragraphs: [
        "Apnea Mate does not tolerate objectionable content or abusive behaviour. In profiles, sessions, spots, groups, events, courses and messages you must not post, send or share:",
      ],
      list: [
        "harassment, bullying, intimidation or threats towards anyone;",
        "content that incites hatred or discriminates on grounds of origin, religion, gender, sexual orientation, disability or other personal characteristics;",
        "sexually explicit content, or content that targets minors inappropriately;",
        "violence, gore, or content that encourages self-harm;",
        "spam, scams, unsolicited advertising or misleading links;",
        "illegal content, or content that infringes copyright, trademarks or other people's privacy (for example personal data or photos of others without consent);",
        "impersonation or fake profiles;",
        "encouragement of dangerous practices, such as breath-hold diving in water without a buddy or beyond your limits.",
      ],
    },
    {
      number: "3",
      title: "Reports, blocking and enforcement",
      paragraphs: [
        "You can report any user, message, session, spot, group, event or course from its «Report» menu, and block a user from their profile or from the chat. A blocked user cannot message you privately, and you no longer see their messages or find their profile in search.",
        "We review every report within 24 hours. Content that breaks these rules is removed, and the accounts responsible are suspended or deleted, without notice if needed. In serious cases we may inform the competent authorities.",
      ],
    },
    {
      number: "4",
      title: "Content you post",
      paragraphs: [
        "Content you post stays yours. By posting it you give us a non-exclusive, free right to show it to other users within Apnea Mate so the service works. You are responsible for what you post and confirm that you have the right to post it.",
      ],
    },
    {
      number: "5",
      title: "Freediving safety",
      paragraphs: [
        "Freediving is a potentially dangerous activity. Apnea Mate connects freedivers, instructors and schools, but it does not replace training by a recognised agency or a doctor's assessment.",
        "The app's training tools are for dry (on land) training only. Never practise breath-hold in water alone.",
        "Sessions, outings, events and courses are organised by users, schools and instructors, who are responsible for them. Apnea Mate does not organise these activities or check the conditions in which they take place.",
      ],
    },
    {
      number: "6",
      title: "Liability",
      paragraphs: [
        "Apnea Mate is provided as is. To the extent permitted by law, we are not liable for content posted by users or for damage arising from activities organised through the app.",
      ],
    },
    {
      number: "7",
      title: "Changes and governing law",
      paragraphs: [
        "We may update these terms. If we make important changes, we will ask you to accept them again in the app.",
        "These terms are governed by Italian law. The Privacy Policy applies to the processing of personal data.",
      ],
    },
    {
      number: "8",
      title: "Contact",
      paragraphs: [`For questions or urgent reports, write to ${SUPPORT_EMAIL}.`],
    },
  ],
});

export const getTermsOfUse = (lang: Language): TermsOfUse => (lang === "en" ? en() : it());
export const getTermsLastUpdated = (lang: Language): string => TERMS_LAST_UPDATED[lang];
