// DRAFT, TO BE REVIEWED BY THE OWNER BEFORE THE LAUNCH.
// Every sentence describes what the site does today: change this text when that
// changes, along with `updated`. The contact address is in contact.ts.
import type { LegalDocument } from "./types";

export const privacy: LegalDocument = {
  updated: "2026-12-11",
  ar: {
    intro: "توضح هذه الصفحة ما تحفظه عزيمة عنك، ولماذا، وكيف تحذفه.",
    sections: [
      {
        title: "ما نحفظه",
        body: [
          [
            "حسابك: بريدك الإلكتروني، وكلمة المرور بصيغة مشفّرة لا يمكننا قراءتها، والاسم الظاهر إذا اخترته.",
            "إذا سجّلت الدخول باستخدام Google: يرسل إلينا Google بريدك واسمك ورابط صورتك، وتُحفظ مع حسابك. لا نعرض اسمك أو صورتك من Google لأحد.",
            "إذا أضفت خدمة: كل ما تكتبه فيها، وصورها، وأرقام هاتفك وواتساب، وموقعها.",
            "التقييمات والردود والبلاغات التي ترسلها.",
            "إذا طلبت رقم هاتف مقدم خدمة: رمز مشتق من عنوان الإنترنت (IP) لا يكشف العنوان نفسه، لنمنع جمع الأرقام آليًا. نحذفه عادةً خلال يوم.",
          ],
        ],
      },
      {
        title: "ما يراه الآخرون",
        body: [
          "خدمتك المنشورة وصورها ظاهرة للجميع، ويحصل على رقم هاتفك كل من يضغط زر الاتصال أو واتساب في صفحتك. وتظهر تقييماتك للجميع مع اسمك الظاهر، أو بدون اسم إذا لم تختر اسمًا. لا نعرض بريدك الإلكتروني للزوار، لكن يمكن للمشرفين رؤيته.",
        ],
      },
      {
        title: "الموقع",
        body: [
          "إذا بحثت بالقرب منك، يقرّب متصفحك موقعك إلى نحو كيلومتر واحد قبل إرساله إلينا، ويحفظ المكان الذي اخترته في جهازك لمدة تصل إلى سنة.",
          "إذا أضفت خدمة، نحفظ النقطة التي تضعها على الخريطة لتراها أنت والمشرفون فقط. ولا يرى الزوار إلا منطقة تقريبية.",
        ],
      },
      {
        title: "الصور",
        body: [
          "قبل رفع أي صورة، يحذف متصفحك المعلومات المخفية فيها، مثل مكان التقاطها ونوع الجهاز.",
        ],
      },
      {
        title: "الدفع",
        body: ["لا توجد مدفوعات على عزيمة، ولا نطلب معلومات بطاقتك أو حسابك المصرفي ولا نحفظها."],
      },
      {
        title: "ملفات تعريف الارتباط",
        body: [
          "نستخدمها لإبقائك مسجّل الدخول، ولتذكّر لغتك والمكان الذي اخترته. لا نستخدم الإعلانات ولا أدوات التتبع.",
        ],
      },
      {
        title: "من يعالج هذه المعلومات أيضًا",
        body: [
          [
            "Supabase: قاعدة البيانات وتسجيل الدخول والصور ورسائل البريد.",
            "الشركة التي تستضيف الموقع. مثل أي موقع، تتلقى هي و Supabase معلومات تقنية عن كل زيارة، مثل عنوان الإنترنت (IP).",
            "Google: فقط إذا سجّلت الدخول باستخدامه.",
            "OpenFreeMap: فقط عند فتح خريطة، لتحميل صورها.",
            "واتساب وإنستغرام: فقط إذا فتحت رابطًا إليهما.",
          ],
        ],
      },
      {
        title: "حذف حسابك",
        body: [
          "افتح صفحة «حسابي» واختر «حذف حسابي». يُحذف حسابك وخدمتك وصورها ومعلومات التواصل وتقييماتك فورًا ونهائيًا. إذا كان حسابك محظورًا أو خدمتك معلّقة فراسلنا لحذفه.",
          "قد يبقى بعد ذلك:",
          [
            "البلاغات التي أرسلتها، بدون ربطها بحسابك.",
            "سجل قرارات المشرفين، وقد يتضمن اسمك أو اسم خدمتك أو نص تقييم أزالوه.",
            "نسخ في السجلات التقنية والنسخ الاحتياطية، أو صور حفظتها متصفحات الزوار وشبكات التوزيع من قبل.",
          ],
        ],
      },
    ],
  },
  en: {
    intro: "This page explains what Azeema stores about you, why, and how to delete it.",
    sections: [
      {
        title: "What we store",
        body: [
          [
            "Your account: your email, your password in a scrambled form that we cannot read, and your display name if you choose one.",
            "If you log in with Google: Google sends us your email, your name and a link to your picture, which are stored with your account. We do not show your name or picture from Google to anyone.",
            "If you list a service: everything you write in the listing, its photos, your phone and WhatsApp numbers, and its location.",
            "The reviews, replies and reports that you send.",
            "If you ask for the phone number of a provider: a code made from your IP address, which does not reveal the address itself, to stop numbers from being collected automatically. We usually delete it within a day.",
          ],
        ],
      },
      {
        title: "What others see",
        body: [
          "A published listing and its photos are public, and anyone who presses the call or WhatsApp button on it gets your number. Your reviews are public, with your display name, or without a name if you have not chosen one. We do not show your email to visitors, but admins can see it.",
        ],
      },
      {
        title: "Location",
        body: [
          "If you search near you, your browser rounds your location to about one kilometer before it is sent to us, and remembers the place you chose on your device for up to a year.",
          "If you list a service, we store the point that you place on the map, for you and the admins only. Visitors only ever see an approximate area.",
        ],
      },
      {
        title: "Photos",
        body: [
          "Before a photo is uploaded, your browser removes the details hidden in it, such as where it was taken and with what device.",
        ],
      },
      {
        title: "Payments",
        body: [
          "There are no payments on Azeema. We do not ask for card or bank details, and do not store any.",
        ],
      },
      {
        title: "Cookies",
        body: [
          "We use them to keep you logged in, and to remember your language and the place you chose. We have no ads and no tracking tools.",
        ],
      },
      {
        title: "Who else handles this information",
        body: [
          [
            "Supabase: the database, logging in, photos and emails.",
            "The company that hosts the site. As with any website, it and Supabase receive technical details of every visit, such as the IP address.",
            "Google: only if you log in with it.",
            "OpenFreeMap: only when you open a map, to load its images.",
            "WhatsApp and Instagram: only if you open a link to them.",
          ],
        ],
      },
      {
        title: "Deleting your account",
        body: [
          "Open “My account” and choose “Delete my account”. Your account, your listing with its photos and contact details, and your reviews are deleted at once and for good. If your account is banned or your listing is suspended, write to us to have it deleted.",
          "What may remain after that:",
          [
            "Reports that you sent, no longer linked to your account.",
            "The record of what admins decided, which may include your name, the name of your listing, or the text of a review they removed.",
            "Copies in technical logs and backups, and photos that visitors’ browsers and delivery networks have already saved.",
          ],
        ],
      },
    ],
  },
};
