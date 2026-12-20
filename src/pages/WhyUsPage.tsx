import { useEffect, useState } from 'react';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, WHY_US_FAQS } from '../data/brand';
import type { FaqItemRecord } from '../types/cms';

export function WhyUsPage() {
  const { settings, getBlock } = useSiteSettings();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const [liveFaqs, setLiveFaqs] = useState<FaqItemRecord[] | null>(null);
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);

  useEffect(() => {
    let active = true;
    fetch('/api/faqs', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.faqs)) {
          setLiveFaqs(data.faqs as FaqItemRecord[]);
        }
      })
      .catch(() => {
        if (active) setLiveFaqs(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const heading = getBlock('why_us.page.title', 'Frequently Asked Questions');
  const intro = getBlock(
    'why_us.page.intro',
    `Everything couples and families usually ask us before booking. If your question is not here, call us at ${phoneDisplay} — we are happy to talk.`
  );

  // Use live DB FAQs (with dynamic package prices resolved server-side); fallback omits outdated static price contradiction
  const displayItems =
    liveFaqs !== null
      ? liveFaqs.map((f) => ({
          key: `faq-${f.id}`,
          question: f.questionEn,
          answer: f.answerEn,
        }))
      : WHY_US_FAQS.filter((item) => !item.answer.includes('Contact for price')).map((item) => ({
          key: item.question,
          question: item.question,
          answer: item.answer,
        }));

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <h1 className="sec-title-sans">{heading}</h1>
        <p className="sec-intro">{intro}</p>

        <div className="faq">
          {displayItems.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div className={`faq-item${isOpen ? ' open' : ''}`} key={item.key}>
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

