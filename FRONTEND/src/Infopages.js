import React from 'react';
import { Info, Phone, Mail, MapPin, ShieldCheck, Building2, Globe2 } from 'lucide-react';
import useViewport from './useViewport';

/* ───────────────────────────────────────────────────────────────────────
   Shared "hero" header — navy/cyan gradient, dotted world-map texture,
   matches the Login page palette (#0f172a navy + #00D1FF cyan).
   ─────────────────────────────────────────────────────────────────────── */
function InfoHero({ icon, title, subtitle, isMobile }) {
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: isMobile ? '0 0 28px 28px' : '0 0 40px 40px',
        background: 'linear-gradient(135deg, #0f172a 0%, #16314f 55%, #0f172a 100%)',
        padding: isMobile ? '46px 24px 54px' : '70px 40px 78px',
        textAlign: 'center',
        marginBottom: isMobile ? '-28px' : '-40px',
      }}
    >
      {/* Dotted world-map texture, CSS-generated (radial-gradient dot grid
          masked into a loose world-map silhouette using clipped blobs) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(0, 209, 255, 0.35) 1px, transparent 1.6px)',
          backgroundSize: '16px 16px',
          maskImage: `
            radial-gradient(ellipse 16% 30% at 12% 38%, #000 60%, transparent 100%),
            radial-gradient(ellipse 10% 22% at 24% 30%, #000 60%, transparent 100%),
            radial-gradient(ellipse 22% 26% at 46% 60%, #000 60%, transparent 100%),
            radial-gradient(ellipse 16% 34% at 58% 38%, #000 60%, transparent 100%),
            radial-gradient(ellipse 20% 22% at 80% 32%, #000 60%, transparent 100%),
            radial-gradient(ellipse 12% 18% at 90% 55%, #000 60%, transparent 100%)
          `,
          maskComposite: 'add',
          WebkitMaskImage: `
            radial-gradient(ellipse 16% 30% at 12% 38%, #000 60%, transparent 100%),
            radial-gradient(ellipse 10% 22% at 24% 30%, #000 60%, transparent 100%),
            radial-gradient(ellipse 22% 26% at 46% 60%, #000 60%, transparent 100%),
            radial-gradient(ellipse 16% 34% at 58% 38%, #000 60%, transparent 100%),
            radial-gradient(ellipse 20% 22% at 80% 32%, #000 60%, transparent 100%),
            radial-gradient(ellipse 12% 18% at 90% 55%, #000 60%, transparent 100%)
          `,
          WebkitMaskComposite: 'source-over',
          opacity: 0.9,
        }}
      />
      {/* Ambient cyan glow, same light-source language as the Login card */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(0, 209, 255, 0.18) 0%, transparent 65%)',
        }}
      />

      <div style={{ position: 'relative', zIndex: 2, animation: 'infoHeroIn 0.7s cubic-bezier(0.16, 1, 0.3, 1) both' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: isMobile ? '54px' : '64px',
            height: isMobile ? '54px' : '64px',
            borderRadius: '18px',
            background: 'rgba(0, 209, 255, 0.12)',
            border: '1px solid rgba(0, 209, 255, 0.35)',
            marginBottom: '18px',
          }}
        >
          {icon}
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: isMobile ? '26px' : '38px',
            fontWeight: '800',
            letterSpacing: '0.5px',
            color: '#ffffff',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            style={{
              margin: '12px auto 0',
              maxWidth: '480px',
              fontSize: isMobile ? '13px' : '14.5px',
              color: '#94a3b8',
              lineHeight: 1.7,
              fontWeight: '500',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>

      <style>{`
        @keyframes infoHeroIn {
          from { opacity: 0; transform: translateY(14px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes infoCardIn {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .info-anim { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

const sharedStyles = (isMobile) => ({
  container: {
    padding: 0,
    backgroundColor: '#f8fafc',
    height: '100%',
    overflowY: 'auto',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    boxSizing: 'border-box',
    fontFamily: "'Inter', sans-serif",
  },
  body: {
    position: 'relative',
    zIndex: 3,
    padding: isMobile ? '18px' : '0 30px 30px',
    maxWidth: '1100px',
    margin: '0 auto',
  },
  card: {
    backgroundColor: '#ffffff',
    padding: isMobile ? '20px' : '30px',
    borderRadius: isMobile ? '18px' : '28px',
    boxShadow: '0 14px 34px rgba(15, 23, 42, 0.08)',
    border: '1px solid #eef2f7',
    marginBottom: '20px',
  },
  sectionTitle: { fontSize: '15px', fontWeight: '800', color: '#1F3A5F', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' },
  paragraph: { fontSize: '14px', color: '#475569', lineHeight: 1.8, margin: '0 0 14px 0' },
  tagline: {
    display: 'inline-block', marginTop: '6px', fontSize: '13px', fontWeight: '700',
    color: '#1F3A5F', backgroundColor: '#e8f0fe', padding: '6px 16px', borderRadius: '20px'
  },
  officeGrid: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '22px' },
  officeCard: {
    backgroundColor: '#ffffff',
    borderRadius: '24px',
    boxShadow: '0 16px 40px rgba(15, 23, 42, 0.09)',
    border: '1px solid #eef2f7',
    position: 'relative',
    overflow: 'hidden',
    transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease',
  },
  officeHeader: (isMobile) => ({
    position: 'relative',
    overflow: 'hidden',
    background: 'linear-gradient(135deg, #0f172a 0%, #1F3A5F 60%, #16314f 100%)',
    padding: isMobile ? '20px 20px 18px' : '24px 26px 20px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
  }),
  officeHeaderDots: {
    position: 'absolute',
    inset: 0,
    backgroundImage: 'radial-gradient(rgba(0, 209, 255, 0.4) 1px, transparent 1.4px)',
    backgroundSize: '13px 13px',
    opacity: 0.5,
  },
  officeIconBadge: {
    position: 'relative',
    zIndex: 2,
    width: '46px',
    height: '46px',
    borderRadius: '14px',
    background: 'rgba(0, 209, 255, 0.14)',
    border: '1px solid rgba(0, 209, 255, 0.4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  officeBody: (isMobile) => ({ padding: isMobile ? '20px' : '24px 26px 26px' }),
  officeBadge: {
    position: 'absolute',
    top: '18px',
    right: '18px',
    fontSize: '9.5px',
    fontWeight: '800',
    color: '#0f172a',
    backgroundColor: '#00D1FF',
    padding: '4px 10px',
    borderRadius: '20px',
    letterSpacing: '0.5px',
    textTransform: 'uppercase',
    zIndex: 2,
  },
  contactRow: { display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' },
  iconWrap: { backgroundColor: '#eef9ff', padding: '9px', borderRadius: '12px', flexShrink: 0, display: 'flex', border: '1px solid #d8f1fb' },
  contactLabel: { fontSize: '11px', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', marginBottom: '2px', letterSpacing: '0.4px' },
  contactValue: { fontSize: '14px', fontWeight: '600', color: '#1F3A5F', lineHeight: 1.6 },
  link: { color: '#0f6e8c', textDecoration: 'none', fontWeight: '700' },
  officeTitle: { fontSize: '16px', fontWeight: '800', color: '#ffffff', letterSpacing: '0.2px', position: 'relative', zIndex: 2 },
  officeSubtitle: { fontSize: '11.5px', fontWeight: '600', color: '#94c5e0', marginTop: '3px', position: 'relative', zIndex: 2, letterSpacing: '0.3px' },
});

export function AboutUs() {
  const { isMobile } = useViewport();
  const styles = sharedStyles(isMobile);
  return (
    <div style={styles.container}>
      <InfoHero
        icon={<Info size={isMobile ? 24 : 28} color="#00D1FF" />}
        title="About Us"
        subtitle="The team and platform behind your fleet's visibility."
        isMobile={isMobile}
      />
      <div style={styles.body}>
        <div className="info-anim" style={{ ...styles.card, animation: 'infoCardIn 0.6s 0.05s cubic-bezier(0.16, 1, 0.3, 1) both' }}>
          <p style={styles.paragraph}>
            OptiFleet is a smart Fleet Management and Vehicle Tracking Platform developed by Neogeoinfo
            Technologies Limited. The platform provides real-time vehicle tracking, route optimization,
            geofencing, driver monitoring, and fleet analytics to improve operational efficiency, safety,
            and visibility.
          </p>
          <p style={styles.paragraph}>
            Designed for logistics, transportation, mining, oil &amp; gas, and other fleet-based industries,
            OptiFleet helps organizations make informed decisions through accurate tracking and actionable
            insights.
          </p>
          <span style={styles.tagline}>&ldquo;Vigilance Over Movement&rdquo;</span>
        </div>
      </div>
    </div>
  );
}

export function ContactUs() {
  const { isMobile } = useViewport();
  const styles = sharedStyles(isMobile);

  const offices = [
    {
      title: 'Delhi NCR',
      subtitle: 'Gurugram, Haryana',
      isRegistered: true,
      address: (
        <>Neogeoinfo Technologies Limited<br />349&ndash;354, 3rd Floor, JMD Megapolis,<br />Sector 48, Gurugram, Haryana &ndash; 122018</>
      ),
      phones: [{ label: 'Phone', value: '+91 8287 993 694', tel: '+918287993694' }],
    },
    {
      title: 'Hyderabad',
      subtitle: 'Telangana',
      isRegistered: false,
      address: (
        <>NSL Arena, Tower 2, 4th Floor,<br />Uppal &ndash; Ramanthapur Rd,<br />Hyderabad, Telangana &ndash; 500039</>
      ),
      phones: [
        { label: 'Phone', value: '040-4211101', tel: '0404211101' },
        { label: '', value: '040-4211102', tel: '0404211102' },
        { label: 'Mobile', value: '+91 9885 069 780', tel: '+919885069780' },
      ],
    },
    {
      title: 'Kolkata',
      subtitle: 'West Bengal',
      isRegistered: false,
      address: (
        <>NeoGeoinfo Technologies Ltd.,<br />1106, 11th Floor, P S Srijan Corporate Park,<br />Tower &ndash; II, Sector &ndash; V, Salt Lake,<br />Kolkata &ndash; 700091</>
      ),
      phones: [{ label: 'Phone', value: '033 45277478', tel: '03345277478' }],
    },
    {
      title: 'Bangalore',
      subtitle: 'Karnataka',
      isRegistered: false,
      address: (
        <>340 A, Vinara Homes, 2nd Floor,<br />Talkeveri Layout, Amruthahalli Main Road,<br />Bengaluru, Karnataka</>
      ),
      phones: [],
    },
  ];

  return (
    <div style={styles.container}>
      <InfoHero
        icon={<Phone size={isMobile ? 24 : 28} color="#00D1FF" />}
        title="Contact Us"
        subtitle="Reach the OptiFleet team at any of our offices below."
        isMobile={isMobile}
      />
      <div style={styles.body}>
        <div className="info-anim" style={{ ...styles.card, animation: 'infoCardIn 0.6s 0.05s cubic-bezier(0.16, 1, 0.3, 1) both' }}>
          <div style={styles.sectionTitle}><Building2 size={16} /> Neogeoinfo Technologies Limited</div>
          <div style={styles.contactRow}>
            <div style={styles.iconWrap}><Globe2 size={18} color="#0f6e8c" /></div>
            <div>
              <div style={styles.contactLabel}>Website</div>
              <a href="http://www.neogeoinfo.com" target="_blank" rel="noreferrer" style={styles.link}>
                www.neogeoinfo.com
              </a>
            </div>
          </div>
        </div>

        <div style={styles.officeGrid}>
          {offices.map((office, idx) => (
            <div
              key={office.title}
              className="info-anim office-card-hover"
              style={{
                ...styles.officeCard,
                animation: `infoCardIn 0.6s ${0.08 + idx * 0.08}s cubic-bezier(0.16, 1, 0.3, 1) both`,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-6px)';
                e.currentTarget.style.boxShadow = '0 26px 46px rgba(15, 23, 42, 0.16)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 16px 40px rgba(15, 23, 42, 0.09)';
              }}
            >
              <div style={styles.officeHeader(isMobile)}>
                <div style={styles.officeHeaderDots} aria-hidden="true" />
                {office.isRegistered && <span style={styles.officeBadge}>HQ</span>}
                <div style={styles.officeIconBadge}>
                  <MapPin size={20} color="#00D1FF" />
                </div>
                <div>
                  <div style={styles.officeTitle}>{office.title}</div>
                  <div style={styles.officeSubtitle}>{office.subtitle}</div>
                </div>
              </div>

              <div style={styles.officeBody(isMobile)}>
                <div style={styles.contactRow}>
                  <div style={styles.iconWrap}><MapPin size={18} color="#0f6e8c" /></div>
                  <div style={styles.contactValue}>{office.address}</div>
                </div>

                {office.phones.length > 0 && (
                  <div style={{ ...styles.contactRow, marginBottom: 0 }}>
                    <div style={styles.iconWrap}><Phone size={18} color="#0f6e8c" /></div>
                    <div>
                      {office.phones.map((p, i) => (
                        <div key={i} style={{ marginBottom: i < office.phones.length - 1 ? '6px' : 0 }}>
                          {p.label && <div style={styles.contactLabel}>{p.label}</div>}
                          <a href={`tel:${p.tel}`} style={styles.link}>{p.value}</a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}

export function PrivacyPolicy() {
  const { isMobile } = useViewport();
  const styles = sharedStyles(isMobile);
  return (
    <div style={styles.container}>
      <InfoHero
        icon={<ShieldCheck size={isMobile ? 24 : 28} color="#00D1FF" />}
        title="Privacy Policy"
        subtitle="How we collect, use, and protect your fleet data."
        isMobile={isMobile}
      />
      <div style={styles.body}>
        <div className="info-anim" style={{ ...styles.card, animation: 'infoCardIn 0.6s 0.05s cubic-bezier(0.16, 1, 0.3, 1) both' }}>
          <p style={styles.paragraph}>
            At OptiFleet, we value and respect your privacy. We are committed to protecting your personal
            information and ensuring transparency in how data is collected, processed, and used.
          </p>
          <p style={styles.paragraph}>
            The application may collect fleet-related information such as vehicle details, device
            information, driver information, GPS location data, and trip history for operational,
            monitoring, analytics, security, and service improvement purposes.
          </p>
          <p style={styles.paragraph}>
            All information is handled securely and is never sold, rented, or shared with unauthorized
            third parties. Data is used solely to provide reliable fleet tracking, monitoring, reporting,
            and related services.
          </p>
          <p style={{ ...styles.paragraph, margin: 0 }}>
            By using OptiFleet, users consent to the collection and processing of information required to
            deliver fleet management and vehicle tracking services.
          </p>
        </div>
      </div>
    </div>
  );
}
