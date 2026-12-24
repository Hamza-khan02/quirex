import React from 'react'
import { Link } from 'react-router-dom';
import { CiLocationOn } from "react-icons/ci";
import { LuPhoneCall } from "react-icons/lu";
import { BsEnvelope } from "react-icons/bs";
import Logo from '../common/Logo';
import SocialLinks from '../common/SocialLinks';
import { SITE } from '../../config/site';

const Footer = () => {
  return (
    <>
      <footer className="footer">
        <div className="row g-4">
          <div className="col-12 col-md-6 col-lg-4">
            <Logo to="/" />
            <p>{SITE.description}</p>
            <div className="footer-contact">
              <p><CiLocationOn />{SITE.address}</p>
              <p><LuPhoneCall /><a href={`tel:${SITE.phone.replace(/[^\d+]/g, '')}`}>{SITE.phone}</a></p>
              <p><BsEnvelope /><a href={`mailto:${SITE.email}`}>{SITE.email}</a></p>
            </div>
            <SocialLinks className="footer-social mt-3" linkClassName="text-white" />
          </div>

          <div className="col-6 col-md-3 col-lg-2 offset-lg-1">
            <h5>Company</h5>
            <Link to="/about">About</Link>
            <Link to="/property">Properties</Link>
            <Link to="/services">Services</Link>
            <Link to="/contact">Contact us</Link>
          </div>

          <div className="col-6 col-md-3 col-lg-2">
            <h5>Explore</h5>
            <Link to="/property?listingType=sale">Homes for Sale</Link>
            <Link to="/property?listingType=rent">Homes for Rent</Link>
            <Link to="/property?propertyType=flat">Flats</Link>
            <Link to="/property?propertyType=shop">Shops</Link>
            <Link to="/property?propertyType=land">Land</Link>
            <Link to="/home-planner">AI Home Planner</Link>
          </div>

          <div className="col-6 col-md-3 col-lg-3">
            <h5>My Account</h5>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
            <Link to="/user-profile">My account</Link>
            <Link to="/user-wishlist">Wish List</Link>
            <Link to="/user-requests">My Requests</Link>
          </div>
        </div>
      </footer>

      <div className="footer-bottom">
        &copy; {new Date().getFullYear()} {SITE.name}. All rights reserved.
      </div>
    </>
  )
}

export default Footer
