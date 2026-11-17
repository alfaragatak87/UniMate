import { PRIVACY_POLICY_SECTIONS } from '../content/privacyPolicy';
import './privacy.css';

// Isi kebijakan privasi; dipakai oleh gerbang persetujuan awal dan kategori Privasi di Pengaturan.
export default function PrivacyPolicyBody() {
  return (
    <div className="privacy-body">
      {PRIVACY_POLICY_SECTIONS.map(section => (
        <section key={section.id} className="privacy-section" aria-labelledby={`privacy-${section.id}`}>
          <h3 id={`privacy-${section.id}`}>{section.title}</h3>
          {section.paragraphs.map(text => <p key={text}>{text}</p>)}
          {section.items.length > 0 && (
            <ul>
              {section.items.map(text => <li key={text}>{text}</li>)}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
