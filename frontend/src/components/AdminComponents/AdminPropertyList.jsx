import React from 'react'
import { Link } from 'react-router-dom';
import Swal from 'sweetalert2';
import NavBar from '../landingComponents/NavBar'
import PageHeader from '../common/PageHeader';
import ExportButtons from '../common/ExportButtons';
import PropertyCard from '../common/PropertyCard';
import PropertyFilters from '../common/PropertyFilters';
import Pagination from '../common/Pagination';
import { usePropertySearch } from '../common/usePropertySearch';
import { HiStar, HiOutlineStar } from 'react-icons/hi2';
import { api } from '../../config/api';

const AdminPropertyList = () => {
  const { items, total, page, pages, loaded, searchParams, setSearchParams, setPage, refresh } = usePropertySearch();

  const handleDeleteProperty = async (property) => {
    const result = await Swal.fire({
      title: "Are you sure ?",
      text: `Delete "${property.title}"? Its sale record and reviews are deleted too. You won't be able to revert this!`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: "Yes, delete it!"
    });
    if (!result.isConfirmed) return;

    const response = await api.post('/api/delete-property', { _id: property._id });
    Swal.fire({
      title: "Delete Property.",
      text: response?.data?.message,
      icon: response?.data?.code == 200 ? "success" : "error",
    });
    refresh();
  }

  // Puts a property on the home page's Featured Properties or takes it off.
  const handleToggleFeatured = async (property) => {
    const response = await api.post('/api/admin-feature-property', { _id: property._id, featured: !property.featured });
    if (response?.data?.code != 200) {
      Swal.fire({ title: "Featured Properties", text: response?.data?.message, icon: "error" });
      return;
    }
    refresh();
  }

  return (
    <>
      <NavBar />
      <PageHeader eyebrow="Admin" title="All Listings" subtitle="Search, edit, feature and remove properties. Starred ones lead the home page.">
        <ExportButtons dataset="properties" label="all properties" />
      </PageHeader>
      <div className="dh-container dh-overlap pb-5">
        <div>
          <PropertyFilters searchParams={searchParams} setSearchParams={setSearchParams} />
          {loaded && <p className="dh-results-count">{total} {total === 1 ? 'property' : 'properties'} found</p>}

          <div className='row g-4 py-3'>
            {items.map((item) => (
              <div key={item._id} className='col-sm-6 col-lg-4 col-xxl-3'>
                <PropertyCard property={item}>
                  <div className='d-flex gap-2'>
                    <button
                      type='button'
                      onClick={() => handleToggleFeatured(item)}
                      className='btn btn-outline-secondary p-1 flex-fill dh-feature-toggle'
                      aria-pressed={Boolean(item.featured)}
                      aria-label={`${item.featured ? 'Remove' : 'Add'} "${item.title}" ${item.featured ? 'from' : 'to'} the featured list`}
                    >
                      {item.featured ? <HiStar aria-hidden="true" /> : <HiOutlineStar aria-hidden="true" />}
                      {item.featured ? 'Featured' : 'Feature'}
                    </button>
                    <Link to={`/admin-edit/${item._id}`} className='btn btn-outline-primary p-1 flex-fill'>Edit</Link>
                    <button onClick={() => handleDeleteProperty(item)} className='btn btn-outline-danger p-1 flex-fill'>Delete</button>
                  </div>
                </PropertyCard>
              </div>
            ))}
          </div>
          {loaded && items.length == 0 && <h4 className='text-center my-4'>No Record Found</h4>}
          <Pagination page={page} pages={pages} onChange={setPage} />
        </div>
      </div>
    </>
  )
}

export default AdminPropertyList
