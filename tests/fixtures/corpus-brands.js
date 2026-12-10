// Corpus cases for the brands added with verified domains: one impersonation and one genuine message per brand, plus
// ordinary mail whose sender name or text contains a brand word. Invented senders use reserved domains.

const mail = (name, address, text, links = []) => ({ sender: { name, address }, links, text, attachments: [] });
const l = (text, href) => ({ text, href });
const legit = (id, snapshot, note) => ({ id, kind: "legit", snapshot, expect: { label: "Safe" }, note });
const phish = (id, snapshot, note) => ({ id, kind: "phish", snapshot, expect: { atLeast: "Suspicious" }, note });

export const brandCorpus = [
  phish(
    "phish-airbank-combosquat",
    mail("Air Bank", "info@airbank-overeni.cz", "Váš účet bude zablokován. Přihlaste se a potvrďte své údaje.", [
      l("Přihlásit", "https://airbank-overeni.cz/login"),
    ]),
    "Air Bank name on a look-alike domain with a service word.",
  ),
  legit(
    "legit-airbank-statement",
    mail("Air Bank", "info@airbank.cz", "Váš výpis za říjen je připraven v internetovém bankovnictví.", [
      l("airbank.cz", "https://www.airbank.cz/"),
    ]),
    "Air Bank writes only from airbank.cz.",
  ),
  phish(
    "phish-ppl-combosquat",
    mail("PPL CZ", "info@ppl-zasilka.com", "Vaši zásilku nelze doručit. Doplaťte 35 Kč na odkazu.", [
      l("Zaplatit", "https://ppl-zasilka.com/platba"),
    ]),
    "PPL name on a look-alike domain.",
  ),
  legit(
    "legit-ppl-via-dhl",
    mail("PPL CZ", "noreply@dhl.cz", "Vaše zásilka bude doručena zítra mezi 9 a 12 hodinou.", [
      l("Sledovat zásilku", "https://www.ppl.cz/vyhledat-zasilku"),
    ]),
    "PPL's own page lists dhl.cz among its genuine sender domains.",
  ),
  phish(
    "phish-wise-combosquat",
    mail(
      "Wise Payments",
      "support@wise-verify.com",
      "Your account is on hold. Verify your identity to release your transfer.",
      [l("Verify", "https://wise-verify.com/login")],
    ),
    "Wise name on a look-alike domain.",
  ),
  legit(
    "legit-wise-transfer",
    mail("Wise", "noreply@wise.com", "Your money is on its way. The transfer should arrive by Friday.", [
      l("Track transfer", "https://wise.com/transfers"),
    ]),
    "Wise sends from wise.com.",
  ),
  legit(
    "legit-wise-owl-tutoring",
    mail(
      "Wise Owl Tutoring",
      "hello@wiseowl.example",
      "Be wise with your revision time: our autumn timetable is out.",
      [l("Timetable", "https://wiseowl.example/autumn")],
    ),
    "The word wise in a sender name and text is not a claim to be Wise.",
  ),
  phish(
    "phish-spotify-combosquat",
    mail("Spotify", "no-reply@spotify-billing.com", "Your payment failed. Update your card details to keep Premium.", [
      l("Update", "https://spotify-billing.com/account"),
    ]),
    "Spotify name on a look-alike domain.",
  ),
  legit(
    "legit-spotify-receipt",
    mail("Spotify", "no-reply@spotify.com", "Thanks for your payment. Your Premium plan renews next month.", [
      l("Account", "https://www.spotify.com/account"),
    ]),
    "Spotify sends from spotify.com.",
  ),
  phish(
    "phish-royalmail-combosquat",
    mail(
      "Royal Mail",
      "delivery@royalmail-redelivery.com",
      "We could not deliver your parcel. Pay the 1.99 GBP fee to rebook delivery.",
      [l("Rebook", "https://royalmail-redelivery.com/pay")],
    ),
    "Royal Mail name on a look-alike domain.",
  ),
  legit(
    "legit-royalmail-tracking",
    mail("Royal Mail", "no-reply@royalmail.com", "Your item will be delivered today.", [
      l("Track your item", "https://www.royalmail.com/track-your-item"),
    ]),
    "Royal Mail sends from royalmail.com.",
  ),
  legit(
    "legit-shop-ships-royal-mail",
    mail(
      "Acme Shop",
      "orders@acme-shop.example",
      "Your order has shipped with Royal Mail and should arrive in two days.",
      [l("Order", "https://acme-shop.example/orders/1")],
    ),
    "A shop naming its carrier does not claim to be it.",
  ),
  phish(
    "phish-postnl-combosquat",
    mail(
      "PostNL",
      "info@postnl-pakket.com",
      "Uw pakket wacht op betaling. Betaal de verzendkosten om bezorging te plannen.",
      [l("Betalen", "https://postnl-pakket.com/betalen")],
    ),
    "PostNL name on a look-alike domain.",
  ),
  legit(
    "legit-postnl-be",
    mail("PostNL", "noreply@postnl.be", "Je pakket wordt morgen bezorgd.", [
      l("Volg je pakket", "https://www.postnl.be/track"),
    ]),
    "PostNL Belgium sends from postnl.be.",
  ),
  phish(
    "phish-laposte-combosquat",
    mail(
      "La Poste",
      "colis@laposte-livraison.com",
      "Votre colis est en attente. Réglez les frais de livraison pour le recevoir.",
      [l("Payer", "https://laposte-livraison.com/paiement")],
    ),
    "La Poste name on a look-alike domain.",
  ),
  legit(
    "legit-laposte-notification",
    mail("La Poste", "notification@laposte.net", "Votre boîte de messagerie a été mise à jour.", [
      l("laposte.net", "https://www.laposte.net/"),
    ]),
    "La Poste's mailbox service sends notifications from laposte.net.",
  ),
  legit(
    "legit-shop-hands-to-la-poste",
    mail("Boutique Exemple", "commandes@boutique.example", "Votre colis a été remis à La Poste ce matin.", [
      l("Commande", "https://boutique.example/commande"),
    ]),
    "A shop naming La Poste as its carrier does not claim to be it.",
  ),
  // Brands whose names are ordinary words or one letter from one.
  phish(
    "phish-moneta-combosquat",
    mail("MONETA Money Bank", "info@moneta-overeni.com", "Váš účet byl omezen. Přihlaste se a potvrďte své údaje.", [
      l("Přihlásit", "https://moneta-overeni.com/login"),
    ]),
    "Moneta's full name on a look-alike domain.",
  ),
  legit(
    "legit-moneta-statement",
    mail("MONETA Money Bank", "info@moneta.cz", "Váš výpis za říjen je připraven v Internet Bance.", [
      l("moneta.cz", "https://www.moneta.cz/"),
    ]),
    "Moneta sends from moneta.cz.",
  ),
  legit(
    "legit-coin-shop-moneta",
    mail("Numizmatyka", "sklep@moneta-kolekcja.example", "Nowa moneta w ofercie. Zobacz szczegóły w sklepie.", [
      l("Sklep", "https://moneta-kolekcja.example/nowosci"),
    ]),
    "Moneta is the ordinary word for a coin; a coin shop does not claim the bank.",
  ),
  phish(
    "phish-revolut-combosquat",
    mail(
      "Revolut",
      "no-reply@revolut-verify.com",
      "Your account is restricted. Verify your identity to keep using your card.",
      [l("Verify", "https://revolut-verify.com/login")],
    ),
    "Revolut name on a look-alike domain.",
  ),
  legit(
    "legit-revolut-transfer",
    mail("Revolut", "no-reply@revolut.com", "Your transfer has arrived. You can see it in the app.", [
      l("revolut.com", "https://www.revolut.com/"),
    ]),
    "Revolut sends from revolut.com.",
  ),
  legit(
    "legit-revolt-fitness",
    mail("Revolt Fitness", "hello@revolt.com", "Your class starts at six. Bring a towel.", [
      l("Timetable", "https://revolt.com/classes"),
    ]),
    "Revolt is an ordinary word one letter from Revolut; without a claim it is not a look-alike.",
  ),
  phish(
    "phish-poste-italiane-combosquat",
    mail("Poste Italiane", "info@poste-sicurezza.com", "Il tuo conto è stato sospeso. Accedi e conferma i tuoi dati.", [
      l("Accedi", "https://poste-sicurezza.com/login"),
    ]),
    "Poste Italiane name on a look-alike domain.",
  ),
  legit(
    "legit-poste-italiane-notice",
    mail("Poste Italiane", "noreply@posteitaliane.it", "Il tuo pacco è in consegna oggi.", [
      l("poste.it", "https://www.poste.it/"),
    ]),
    "Poste Italiane sends from poste.it and posteitaliane.it.",
  ),
  legit(
    "legit-postel-bed-shop",
    mail("Postel a spánek", "info@postel.cz", "Nová postel se slevou do neděle.", [
      l("Nabídka", "https://www.postel.cz/akce"),
    ]),
    "Postel is Czech for bed, one letter from PostNL and Poste; a bed shop is not a look-alike.",
  ),
  phish(
    "phish-rohlik-combosquat",
    mail("Rohlik.cz", "info@rohlik-ucet.com", "Platba se nezdařila. Přihlaste se a aktualizujte platební údaje.", [
      l("Přihlásit", "https://rohlik-ucet.com/login"),
    ]),
    "Rohlík's name on a look-alike domain.",
  ),
  legit(
    "legit-rohlik-order",
    mail("Rohlik.cz", "info@rohlik.cz", "Vaše objednávka dorazí dnes mezi 17 a 18 hodinou.", [
      l("Objednávka", "https://www.rohlik.cz/"),
    ]),
    "Rohlík sends from rohlik.cz.",
  ),
  legit(
    "legit-bakery-rohliky",
    mail("Pekárna U Rohlíku", "info@rohliky.cz", "Čerstvé rohlíky každé ráno od šesti.", [
      l("Nabídka", "https://www.rohliky.cz/nabidka"),
    ]),
    "Rohlíky are bread rolls; a bakery's domain is not a look-alike of the grocer.",
  ),
  // ČSOB and its group companies (csob.cz/bezpecnost, csob.cz/skupina-csob) and ČSOB Slovakia.
  phish(
    "phish-csob-combosquat",
    mail("ČSOB", "bezpecnost@csob-overeni.com", "Váš účet byl zablokován. Přihlaste se a ověřte své údaje.", [
      l("Přihlásit", "https://csob-overeni.com/login"),
    ]),
    "ČSOB's name on a look-alike domain with a sign-in link.",
  ),
  phish(
    "phish-csob-leasing-typo",
    mail(
      "ČSOB Leasing",
      "info@csob1easing.com",
      "Evidujeme nezaplacenou splátku. Zaplaťte ji prosím ještě dnes, jinak předáme pohledávku k vymáhání.",
      [l("Zaplatit", "https://csob1easing.com/platba")],
    ),
    "A digit-for-letter look-alike of ČSOB Leasing's domain.",
  ),
  legit(
    "legit-csob-statement",
    mail("ČSOB", "info@csob.cz", "Váš výpis z účtu za listopad je připraven v ČSOB Smart.", [
      l("csob.cz", "https://www.csob.cz/"),
    ]),
    "ČSOB sends from csob.cz.",
  ),
  legit(
    "legit-csob-pension",
    mail("ČSOB Penzijní společnost", "info@csob-penze.cz", "Roční výpis z penzijního spoření je k dispozici.", []),
    "ČSOB's pension company sends from csob-penze.cz, listed on ČSOB's group page.",
  ),
  legit(
    "legit-csob-sk-insurance",
    mail(
      "ČSOB Poisťovňa",
      "infolinka@csob.sk",
      "Vaša poistná zmluva bola obnovená. Podrobnosti nájdete v aplikácii.",
      [],
    ),
    "ČSOB Slovakia's insurer writes from csob.sk.",
  ),
  legit(
    "legit-csop-nature-volunteers",
    mail("ČSOP", "info@csop.cz", "Pozvánka na sobotní brigádu ČSOP na Kokořínsku.", [
      l("Přihláška", "https://www.csop.cz/akce"),
    ]),
    "The Czech Union for Nature Conservation is one letter from ČSOB.",
  ),
  legit(
    "legit-friend-mentions-csob",
    mail("Petr Novák", "petr.novak@gmail.com", "Ahoj, hypotéku mám u ČSOB, doporučuju se jim ozvat.", []),
    "A friend naming ČSOB claims nothing.",
  ),
];
