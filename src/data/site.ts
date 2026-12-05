export const site = {
    name: 'Athar Ahmed',
    role: 'Robotics Engineer',
    location: 'Bangalore, India',
    description:
        'Athar Ahmed builds robots that have to work in the real world: localisation, perception, navigation and the hardware underneath, across a fleet of 100+ autonomous robots.',
    email: 'atharahmed01@gmail.com',
    phone: '+91 93537 29262',
    phoneHref: 'tel:+919353729262',
    linkedin: 'https://www.linkedin.com/in/athar-ahmed-2ba617208',
    github: 'https://github.com/atharrrrr',
    /**
     * Visitor analytics (Umami Cloud, free Hobby plan, cookieless).
     * Paste the "Website ID" from cloud.umami.is → Settings → Websites.
     * Left empty, no analytics script is loaded at all.
     */
    analytics: {
        umamiId: 'f84e54b1-94b9-4784-af9d-3212ae2f23aa',
        script: 'https://cloud.umami.is/script.js',
        /** Only count visits on the live site, not local dev or previews. */
        domains: 'atharrrrr.github.io',
    },
};

/** Prefix an internal path with the configured base (e.g. /athar-portfolio). */
export const url = (path = '') => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    return `${base}/${path.replace(/^\//, '')}`;
};

/** Render *emphasis* in a title as the serif italic accent. Input is our own data, escaped first. */
export const accent = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
     .replace(/\*(.+?)\*/g, '<em>$1</em>');
