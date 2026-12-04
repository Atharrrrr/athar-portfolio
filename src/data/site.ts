export const site = {
    name: 'Athar Ahmed',
    role: 'Robotics Engineer',
    description:
        'Athar Ahmed is a robotics engineer who builds autonomous systems end to end: perception, localization, planning, control and the operator tools on top.',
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
