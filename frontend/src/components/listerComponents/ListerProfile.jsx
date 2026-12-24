import React from 'react';
import NavBar from '../landingComponents/NavBar';
import ProfileForm from '../common/ProfileForm';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';

const ListerProfile = () => (
  <>
    <NavBar />
    <PageHeader eyebrow="Account" title="My Profile" subtitle="Buyers see your name, picture and phone number on the properties listed under you.">
      <AccountTabs />
    </PageHeader>
    <ProfileForm />
  </>
);

export default ListerProfile;
