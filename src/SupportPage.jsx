import { useEffect, useState } from "react";
import "./SupportPage.css";

const COPY = {
  EN: {
    title: "GoMarket Support",
    description: "Help with buying, selling and using GoMarket across Georgia.",
    intro: "How can we help?",
    introText: "Find answers to common questions below. If you still need help, email our support team.",
    contact: "Email customer support",
    contactHint: "Include the email address on your GoMarket account and a short description of the issue. Never send your password or verification codes.",
    buying: "Buying and contacting sellers",
    buyingText: "Open a listing and use Message seller to ask questions. Check the item, seller details and agreed terms before arranging payment or collection.",
    selling: "Posting and managing an ad",
    sellingText: "Sign in, choose Post an ad, add accurate details and clear photos, then publish. You can manage your own active ads from My Ads.",
    account: "Account and sign-in",
    accountText: "Use the email address linked to your account. If you cannot sign in, try the password reset option on the sign-in screen.",
    safety: "Safety and reporting",
    safetyText: "Keep conversations on GoMarket where possible. Do not share passwords or one-time codes. Use the report or block controls if a listing or user seems suspicious.",
    unavailable: "Need more help?",
    home: "Back to GoMarket",
    language: "Language",
    notice: "Support is provided by email. Do not include payment card details, passwords or identity documents in your message."
  },
  KA: {
    title: "GoMarket მხარდაჭერა",
    description: "დახმარება GoMarket-ის ყიდვის, გაყიდვისა და გამოყენების საკითხებზე საქართველოში.",
    intro: "როგორ შეგვიძლია დაგეხმაროთ?",
    introText: "იხილეთ ხშირად დასმულ კითხვებზე პასუხები. დამატებითი დახმარებისთვის მოგვწერეთ მხარდაჭერის გუნდს.",
    contact: "მხარდაჭერის ელფოსტა",
    contactHint: "მიუთითეთ GoMarket-ის ანგარიშთან დაკავშირებული ელფოსტა და პრობლემის მოკლე აღწერა. არასოდეს გაგზავნოთ პაროლი ან დამადასტურებელი კოდი.",
    buying: "ყიდვა და გამყიდველთან დაკავშირება",
    buyingText: "გახსენით განცხადება და კითხვების დასასმელად გამოიყენეთ გამყიდველთან შეტყობინების ფუნქცია. გადახდამდე ან ნივთის მიღებამდე გადაამოწმეთ ნივთი, გამყიდველის ინფორმაცია და შეთანხმების პირობები.",
    selling: "განცხადების განთავსება და მართვა",
    sellingText: "შედით ანგარიშში, აირჩიეთ განცხადების დამატება, შეავსეთ ზუსტი ინფორმაცია და დაამატეთ მკაფიო ფოტოები. თქვენი აქტიური განცხადებების მართვა შეგიძლიათ განყოფილებაში ჩემი განცხადებები.",
    account: "ანგარიში და შესვლა",
    accountText: "გამოიყენეთ ანგარიშთან დაკავშირებული ელფოსტა. თუ ვერ შედიხართ, სცადეთ პაროლის აღდგენა შესვლის ეკრანზე.",
    safety: "უსაფრთხოება და შეტყობინება",
    safetyText: "შეძლებისდაგვარად, მიმოწერა GoMarket-ზე გააგრძელეთ. არ გააზიაროთ პაროლები ან ერთჯერადი კოდები. საეჭვო განცხადების ან მომხმარებლის შემთხვევაში გამოიყენეთ შეტყობინების ან დაბლოკვის ფუნქცია.",
    unavailable: "გჭირდებათ დამატებითი დახმარება?",
    home: "GoMarket-ზე დაბრუნება",
    language: "ენა",
    notice: "მხარდაჭერა ელფოსტით ხორციელდება. წერილში არ მიუთითოთ ბარათის მონაცემები, პაროლები ან პირადობის დამადასტურებელი დოკუმენტები."
  },
  RU: {
    title: "Поддержка GoMarket",
    description: "Помощь с покупками, продажами и использованием GoMarket в Грузии.",
    intro: "Чем мы можем помочь?",
    introText: "Ниже приведены ответы на частые вопросы. Если нужна дополнительная помощь, напишите нашей службе поддержки.",
    contact: "Написать в поддержку",
    contactHint: "Укажите адрес электронной почты вашего аккаунта GoMarket и кратко опишите проблему. Никогда не отправляйте пароль или коды подтверждения.",
    buying: "Покупка и связь с продавцами",
    buyingText: "Откройте объявление и используйте кнопку сообщения продавцу, чтобы задать вопросы. Проверьте товар, данные продавца и условия договорённости до оплаты или получения.",
    selling: "Публикация и управление объявлением",
    sellingText: "Войдите в аккаунт, выберите публикацию объявления, укажите точные сведения и добавьте чёткие фотографии. Управлять своими активными объявлениями можно в разделе «Мои объявления».",
    account: "Аккаунт и вход",
    accountText: "Используйте адрес электронной почты, связанный с аккаунтом. Если не удаётся войти, попробуйте восстановить пароль на экране входа.",
    safety: "Безопасность и жалобы",
    safetyText: "По возможности общайтесь внутри GoMarket. Не сообщайте пароли и одноразовые коды. Если объявление или пользователь вызывают подозрения, воспользуйтесь функциями жалобы или блокировки.",
    unavailable: "Нужна дополнительная помощь?",
    home: "Вернуться в GoMarket",
    language: "Язык",
    notice: "Поддержка работает по электронной почте. Не указывайте в письме данные банковской карты, пароли или документы, удостоверяющие личность."
  }
};

const SUPPORT_EMAIL = "gomarket.ge@gmail.com";

export default function SupportPage() {
  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem("gomarket-language");
      return COPY[saved] ? saved : "EN";
    } catch {
      return "EN";
    }
  });
  const copy = COPY[language];

  useEffect(() => {
    document.documentElement.lang = language === "KA" ? "ka" : language === "RU" ? "ru" : "en";
    document.title = language === "KA" ? "GoMarket მხარდაჭერა" : language === "RU" ? "Поддержка GoMarket" : "GoMarket Support";
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = copy.description;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = window.location.origin + "/support";
  }, [copy.description, language]);

  function changeLanguage(value) {
    setLanguage(value);
    try { localStorage.setItem("gomarket-language", value); } catch {}
  }

  return (
    <main className="public-support-page">
      <a className="support-skip-link" href="#support-main">{language === "KA" ? "ძირითად შინაარსზე გადასვლა" : language === "RU" ? "Перейти к содержимому" : "Skip to main content"}</a>
      <header className="public-support-header">
        <a href="/" aria-label="GoMarket home"><img src="/gomarket-logo.svg" alt="GoMarket" width="156" height="40" /></a>
        <label className="public-support-language">
          <span>{copy.language}</span>
          <select value={language} onChange={event => changeLanguage(event.target.value)} aria-label={copy.language}>
            <option value="EN">English</option>
            <option value="KA">ქართული</option>
            <option value="RU">Русский</option>
          </select>
        </label>
      </header>
      <section className="public-support-hero" id="support-main" aria-labelledby="public-support-title">
        <p className="public-support-eyebrow">GOMARKET</p>
        <h1 id="public-support-title">{copy.title}</h1>
        <p>{copy.description}</p>
      </section>
      <section className="public-support-content" aria-labelledby="public-support-intro">
        <h2 id="public-support-intro">{copy.intro}</h2>
        <p className="public-support-intro">{copy.introText}</p>
        <div className="public-support-faq">
          {[["buying", copy.buying, copy.buyingText], ["selling", copy.selling, copy.sellingText], ["account", copy.account, copy.accountText], ["safety", copy.safety, copy.safetyText]].map(([id, title, body]) => (
            <article className="public-support-item" key={id}>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
        <section className="public-support-contact" aria-labelledby="public-support-contact-title">
          <h2 id="public-support-contact-title">{copy.unavailable}</h2>
          <p>{copy.contactHint}</p>
          <a className="public-support-email" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("GoMarket support request")}`}>{copy.contact}: {SUPPORT_EMAIL}</a>
          <p className="public-support-notice">{copy.notice}</p>
        </section>
      </section>
      <footer className="public-support-footer">
        <a href="/">{copy.home}</a>
        <span>© {new Date().getFullYear()} GoMarket</span>
      </footer>
    </main>
  );
}
