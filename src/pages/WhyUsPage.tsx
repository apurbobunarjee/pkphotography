import { useState } from 'react';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, WHY_US_FAQS } from '../data/brand';

export function WhyUsPage() {
  const { settings } = useSiteSettings();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const phoneDisplay = settings.phone || BRAND.phoneDisplay;

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <h1 className="sec-title-sans">Frequently Asked Questions</h1>
        <p className="sec-intro">
          Everything couples and families usually ask us before booking. If your question is not
          here, call us at <b>{phoneDisplay}</b> — we are happy to talk.
        </p>

        <div className="faq">
          {WHY_US_FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div className={`faq-item${isOpen ? ' open' : ''}`} key={item.question}>
                <button
                  className="faq-q"
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                >
                  <span>{item.question}</span>
                  <span className="chev" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </span>
                </button>
                {isOpen && <div className="faq-a">{item.answer}</div>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
