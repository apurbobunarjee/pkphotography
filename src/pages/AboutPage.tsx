import { Link } from 'react-router-dom';
import { FacebookIcon, OfficeBlock } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { FOUNDERS } from '../data/brand';

export function AboutPage() {
  return (
    <div className="pk-page-animate">
      <section className="page-sec" style={{ paddingBottom: '10px' }}>
        <div className="wrap-narrow">
          <h1 className="sec-title-sans">About Us</h1>
          <div className="about-copy bn">
            <h2 className="about-welcome">PK Photography-তে স্বাগতম</h2>
            <p>
              বাংলাদেশের শ্রীমঙ্গল থেকে যাত্রা শুরু করা একটি সৃজনশীল ওয়েডিং ফটোগ্রাফি ও
              সিনেমাটোগ্রাফি প্রতিষ্ঠান।
            </p>
            <p>
              <span className="bn-year">২০১৬</span> সালে আমাদের পথচলার শুরু—মানুষের জীবনের অনন্য
              মুহূর্ত, অকৃত্রিম অনুভূতি এবং সময়ের কাছে হারিয়ে যেতে বসা গল্পগুলোকে ধরে রাখার এক
              ভালোবাসা থেকে।
            </p>
            <p>
              আমরা বিশ্বাস করি, প্রতিটি বিয়ে কেবল দুটি মানুষের বন্ধন নয়; এটি দুটি পরিবার, অসংখ্য
              অনুভূতি, কিছু স্বপ্ন আর অগণিত স্মৃতির এক অপূর্ব সমন্বয়। আর প্রতিটি গল্পই তার নিজস্ব
              সৌন্দর্যে অনন্য।
            </p>
            <p>
              গ্রামের সরলতা থেকে শহরের বর্ণিল আয়োজন—বাংলাদেশের নানা প্রান্তে আমরা খুঁজে ফিরি মানুষের
              জীবনের সেই বিশেষ মুহূর্তগুলো। আমাদের ক্যামেরায় ধরা পড়ে শুধু দৃশ্য নয়, ধরা পড়ে হাসি,
              অশ্রু, ভালোবাসা, অপেক্ষা আর না-বলা অনুভূতির গল্প।
            </p>
            <p>
              আমাদের কাছে ফটোগ্রাফি শুধুই একটি শিল্প নয়; এটি সময়কে ছুঁয়ে থাকার এক অনন্য মাধ্যম।
              কারণ মুহূর্তগুলো একদিন অতীত হয়ে যায়, কিন্তু সেই মুহূর্তে জড়িয়ে থাকা অনুভূতিগুলো ছবির
              মধ্য দিয়ে বারবার জীবন্ত হয়ে ফিরে আসে।
            </p>
            <p>আমরা ছবি তুলি আজকের জন্য, কিন্তু গল্পগুলো সংরক্ষণ করি আগামী প্রজন্মের জন্য।</p>
            <p className="about-tagline">
              <strong>PK Photography — Capturing Moments. Preserving Emotions.</strong>
            </p>
            <p className="about-meta">
              শ্রীমঙ্গল, বাংলাদেশ | পথচলা <span className="bn-year">২০১৬</span> থেকে
            </p>
          </div>
        </div>

        {/* Founding Members */}
        <div className="about-block" id="ownersBlock">
          <div id="founders" />
          <p className="caps-label">Our Team</p>
          <h2 className="sec-title">Founding Members</h2>
          <p className="sec-intro">
            Meet the owners — the two photographers who started PK Photography and still lead every
            shoot.
          </p>
          <div className="people-grid">
            {FOUNDERS.map((founder) => (
              <article className="person" key={founder.name}>
                <ResilientImage
                  src={founder.image}
                  alt={founder.imageAlt}
                  loading="lazy"
                  className="w-[212px] h-[212px] rounded-full object-cover object-top mx-auto mb-[18px]"
                />
                <h3>{founder.name}</h3>
                <p className="role">{founder.role}</p>
                <a
                  className="fb-btn"
                  href={founder.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FacebookIcon /> {founder.facebookLabel}
                </a>
              </article>
            ))}
          </div>
        </div>

        {/* Our Team (matches official index.html hidden slots) */}
        <div className="about-block" id="teamBlock">
          <h2 className="sec-title" style={{ fontSize: 'clamp(1.6rem, 3.2vw, 2.1rem)' }}>
            Our Team
          </h2>
          <p className="sec-intro">
            The people behind the camera with Bijoy &amp; Bikash on every shoot.
          </p>
          <div className="team-grid" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => (
              <article className="person team-slot" key={slot} aria-label={`Empty team member slot ${slot}`}>
                <div className="slot-photo" />
                <h3>Add Team Member</h3>
                <p className="role">Team Member</p>
                <p className="slot-num">Empty Slot {slot}</p>
              </article>
            ))}
          </div>
        </div>

        {/* Career Callout */}
        <div className="career-callout wrap-narrow">
          <h2>Start your career with us</h2>
          <Link className="btn-outline" to="/career">
            See Openings
          </Link>
        </div>

        {/* Our Office */}
        <OfficeBlock showDirections />
      </section>
    </div>
  );
}
