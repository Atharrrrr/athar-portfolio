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
