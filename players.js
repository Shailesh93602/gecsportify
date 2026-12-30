// The choices a player can make, and the checks on what they send.
const BRANCHES = {
  it: 'Information Technology', ec: 'Electronics & Communication', cse: 'Computer', civil: 'Civil',
  mech: 'Mechanical', ict: 'Information & Communication Technology', prod: 'Production',
};
const SEMESTERS = { 2: '2nd', 4: '4th', 6: '6th', 8: '8th' };
const ROLES = {
  batsman: { label: 'Batting', options: ['left hand batsman', 'right hand batsman'] },
  bowler: { label: 'Bowling', options: ['left arm fast', 'right arm fast', 'right arm off spin', 'right arm leg spin', 'left arm orthodox', 'left arm wrist spin'] },
  wk: { label: 'Wicket keeping', options: ['wicket keeper batsman', 'wicket keeper bowler'] },
  other: { label: 'Other', options: ['only fielder'] },
};
const TEAMS = Array.from({ length: 10 }, (_, index) => `Team ${index + 1}`);

// Two bowling styles were saved under old names.
const RENAMED = { 'left arm orthodogs': 'left arm orthodox', chinaman: 'left arm wrist spin' };

function roleText(player) {
  return Object.keys(ROLES)
    .map((key) => player[key])
    .filter((value) => value && value !== 'none')
    .map((value) => RENAMED[value] || value)
    .join(', ');
}

function readRegistration(body = {}) {
  const text = (key) => (typeof body[key] === 'string' ? body[key].trim() : '');
  const errors = [];
  const player = { fullname: text('fullname').replace(/\s+/g, ' '), phone: text('phone'), branch: text('branch'), semester: text('semester'), team: 'none' };

  if (player.fullname.length < 2 || player.fullname.length > 60) errors.push('Write your full name (2 to 60 letters).');
  if (!/^[6-9]\d{9}$/.test(player.phone)) errors.push('Write a 10-digit Indian mobile number.');
  if (!Object.hasOwn(BRANCHES, player.branch)) errors.push('Choose your branch.');
  if (!Object.hasOwn(SEMESTERS, player.semester)) errors.push('Choose your semester.');
  for (const [key, role] of Object.entries(ROLES)) {
    const value = text(key);
    if (value && !role.options.includes(value)) errors.push(`Choose ${role.label.toLowerCase()} from the list.`);
    player[key] = value || 'none';
  }
  if (!roleText(player)) errors.push('Choose at least one thing you play as.');
  return { player, errors };
}

module.exports = { BRANCHES, SEMESTERS, ROLES, TEAMS, roleText, readRegistration };
